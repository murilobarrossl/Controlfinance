using ControlFinance.API.Data;
using ControlFinance.API.Models;
using ControlFinance.API.Services.Investments;
using System.Net;
using Microsoft.EntityFrameworkCore;

namespace ControlFinance.API.Services;

public enum PolpCheckRequest
{
    NotNeeded,
    Queued,
    AlreadyQueued,
    Recent,
    UserLimit,
    Capacity,
    Unavailable,
    Busy,
    Yielded,
    ControlUnavailable,
    Started
}

public sealed record PolpResumeSlot(PolpCheckRequest Result, Guid RowId = default, DateTime LockedUntil = default);

// Só por evento (entrada na conta, volta à tela, retomada), nunca agendado: o webhook "consents" é o
// caminho principal e a Polp pede para não fazer polling em GET /consents/{id}. Intervalo mínimo e
// teto de pendentes aprovados pelo dono em 2026-11-24.
public static class PolpConsentStatusRequests
{
    public const string AwaitingStatus = "AWAITING_AUTHORIZATION";
    public static readonly TimeSpan MinInterval = TimeSpan.FromSeconds(10);
    public const int MaxPendingPerUser = 2;
    // A Polp passa para EXPIRED o consentimento pendente há mais de 1 h (docs consents/show).
    public static readonly TimeSpan PendingLifetime = TimeSpan.FromHours(1);
    private const string KeyPrefix = "consent-check:";

    // Limites da fila de verificações interativas aprovados pelo dono em 2026-11-24 (capacidade
    // ajustável em Polp:InteractiveCheckCapacity).
    public const int MaxWaitingPerUser = 2;
    public const int DefaultCapacity = 500;
    public const int MaxAttempts = 3;
    public static readonly TimeSpan Validity = TimeSpan.FromMinutes(2);
    public const string ExpiredError = "Expirada sem processamento";

    public static string Key(Guid localIntegrationId) => PersistentRateLimit.Key(KeyPrefix, localIntegrationId);

    public static async Task<TimeSpan?> TryReserveCheckAsync(AppDbContext db, Guid localIntegrationId, DateTime now, CancellationToken ct) =>
        await PersistentRateLimit.TryAcquireAsync(db, Key(localIntegrationId), MinInterval, 1, now, ct);

    public static string OwnerKey(Guid userId) => PersistentRateLimit.Key("", userId);

    // Só o HMAC com chave do servidor é gravado, nunca o IP.
    public static string? SourceKey(IPAddress? address, IEncryptionService encryption) =>
        address is null ? null : PersistentRateLimit.Key("", encryption.ComputeLookupHash("polp-check-source:" + NetworkSource.Normalize(address)));

    public static int Capacity(IConfiguration? config) =>
        Math.Max(1, config?.GetValue<int?>("Polp:InteractiveCheckCapacity") ?? DefaultCapacity);

    // A retomada síncrona ocupa uma vaga da mesma fila, já em andamento: o lease cobre a espera por vaga no
    // orçamento e uma única tentativa HTTP. Se o processo cair, a linha volta para a fila ao vencer o lease.
    public static readonly TimeSpan ResumeLease = PolpRequestBudget.RequestMaxWait + PolpRetryHandler.AttemptTimeout + TimeSpan.FromSeconds(10);

    private static IQueryable<PolpWebhookEvent> Checks(AppDbContext db) =>
        db.PolpWebhookEvents.AsNoTracking().Where(e => e.Event == PolpInternalEvents.ConsentStatus
            && (e.Status == PolpWebhookEventStatus.Pending || e.Status == PolpWebhookEventStatus.Processing));

    private static string DedupKey(PolpIntegration local) => PolpInbox.DedupKey(new PolpInboxEvent(
        PolpInternalEvents.ConsentStatus, "consents", local.PolpIntegrationId.ToString("D"), null, PolpInboxPriority.Interactive));

    // Lock só para decidir e gravar a vaga, nunca durante a chamada à Polp. A expiração roda aqui também, para
    // que linhas vencidas não ocupem a capacidade nem guardem o código de IP enquanto nenhum worker roda.
    internal static async Task<Microsoft.EntityFrameworkCore.Storage.IDbContextTransaction> LockQueueAsync(AppDbContext db, DateTime now, CancellationToken ct)
    {
        var tx = await db.Database.BeginTransactionAsync(ct);
        try
        {
            if (db.Database.IsNpgsql())
            {
                await db.Database.ExecuteSqlRawAsync("SET LOCAL lock_timeout = '5s'", ct);
                await db.Database.ExecuteSqlAsync($"SELECT pg_advisory_xact_lock({JobLockKeys.ConsentCheckQueue})", ct);
            }
            PolpCheckMetrics.Finished("expired", await PolpInboxStore.ExpireInteractiveAsync(db, now, ct));
            return tx;
        }
        catch
        {
            await tx.DisposeAsync();
            throw;
        }
    }

    public static async Task<PolpCheckRequest> RequestAsync(AppDbContext db, PolpIntegration local, string? sourceKey, int capacity,
        DateTime now, CancellationToken ct, ILogger? logger = null)
    {
        if (local.Status != AwaitingStatus) return PolpCheckRequest.NotNeeded;
        var dedupKey = DedupKey(local);
        var checkKey = Key(local.Id);
        var owner = OwnerKey(local.UserId);
        try
        {
            if (await PolpCheckCircuit.IsOpenAsync(db, now, ct)) return Count(PolpCheckRequest.Unavailable);
            // Pedido repetido não chega ao lock global: só quem pode gerar uma verificação nova disputa por ele.
            if (await Checks(db).AnyAsync(e => e.DedupKey == dedupKey, ct)) return Count(PolpCheckRequest.AlreadyQueued);
            if (await db.PolpApiCooldowns.AsNoTracking().AnyAsync(x => x.ClientKey == checkKey && x.RetryAt > now, ct))
                return Count(PolpCheckRequest.Recent);

            await using var tx = await LockQueueAsync(db, now, ct);
            if (await Checks(db).AnyAsync(e => e.DedupKey == dedupKey, ct)) return Count(PolpCheckRequest.AlreadyQueued);
            var ownerCount = await Checks(db).CountAsync(e => e.OwnerKey == owner, ct);
            if (ownerCount >= MaxWaitingPerUser) return Count(PolpCheckRequest.UserLimit);
            var total = await Checks(db).CountAsync(ct);
            if (total >= capacity)
            {
                if (Interlocked.Exchange(ref _lastCapacityLog, now.Ticks) < (now - TimeSpan.FromMinutes(1)).Ticks)
                    logger?.LogWarning("Fila de verificações interativas da Polp cheia ({Capacity}); novos pedidos recusados", capacity);
                return Count(PolpCheckRequest.Capacity);
            }
            if (await TryReserveCheckAsync(db, local.Id, now, ct) is not null) return Count(PolpCheckRequest.Recent);
            var sourceCount = sourceKey is null ? 0 : await Checks(db).CountAsync(e => e.SourceKey == sourceKey, ct);

            await InsertAsync(db, NewRow(local, dedupKey, owner, sourceKey, PolpWebhookEventStatus.Pending, null), ct);
            await tx.CommitAsync(ct);
            PolpCheckMetrics.Queue(total + 1, ownerCount + 1, sourceCount + 1);
            return Count(PolpCheckRequest.Queued);
        }
        catch (Exception ex) when (ex is not OperationCanceledException || !ct.IsCancellationRequested)
        {
            PolpCheckMetrics.ControlError("queue", ex, logger);
            return Count(PolpCheckRequest.ControlUnavailable);
        }
    }

    public static async Task<PolpResumeSlot> StartResumeAsync(AppDbContext db, PolpIntegration local, string? sourceKey, int capacity,
        DateTime now, CancellationToken ct, ILogger? logger = null)
    {
        var dedupKey = DedupKey(local);
        var owner = OwnerKey(local.UserId);
        try
        {
            if (await PolpCheckCircuit.IsOpenAsync(db, now, ct)) return Resume(PolpCheckRequest.Unavailable);
            if (await Checks(db).AnyAsync(e => e.DedupKey == dedupKey && e.Status == PolpWebhookEventStatus.Processing && e.LockedUntil >= now, ct))
                return Resume(PolpCheckRequest.Busy);

            await using var tx = await LockQueueAsync(db, now, ct);
            var active = await PolpInboxStore.ActiveInteractiveAsync(db, ct);
            var existing = active.FirstOrDefault(e => e.Event == PolpInternalEvents.ConsentStatus && e.DedupKey == dedupKey);
            if (existing?.Status == PolpWebhookEventStatus.Processing) return Resume(PolpCheckRequest.Busy);

            var checks = active.Where(e => e.Event == PolpInternalEvents.ConsentStatus).ToList();
            var ownerCount = checks.Count(e => e.OwnerKey == owner && e.Id != existing?.Id);
            if (existing is null && ownerCount >= MaxWaitingPerUser) return Resume(PolpCheckRequest.UserLimit);
            if (existing is null && checks.Count >= capacity) return Resume(PolpCheckRequest.Capacity);

            var lockedUntil = PolpInboxTime.Now(TimeProvider.System) + ResumeLease;
            var mine = existing ?? NewRow(local, dedupKey, owner, sourceKey, PolpWebhookEventStatus.Processing, lockedUntil);
            if (await PolpInteractiveSlots.MustYieldAsync(db, active, mine.Id, mine.OwnerKey, mine.SourceKey, lockedUntil, null, now, ct))
                return Resume(PolpCheckRequest.Yielded);

            if (existing is null)
            {
                if (await TryReserveCheckAsync(db, local.Id, now, ct) is not null) return Resume(PolpCheckRequest.Recent);
                await InsertAsync(db, mine, ct);
            }
            else if (await db.PolpWebhookEvents
                         .Where(e => e.Id == existing.Id && e.Status == PolpWebhookEventStatus.Pending)
                         .ExecuteUpdateAsync(u => u
                             .SetProperty(e => e.Status, PolpWebhookEventStatus.Processing)
                             .SetProperty(e => e.LockedUntil, lockedUntil), ct) != 1)
            {
                return Resume(PolpCheckRequest.Busy);
            }
            await tx.CommitAsync(ct);
            PolpCheckMetrics.Queue(checks.Count + (existing is null ? 1 : 0), ownerCount + 1,
                checks.Count(e => mine.SourceKey is not null && e.SourceKey == mine.SourceKey && e.Id != mine.Id) + 1);
            PolpCheckMetrics.Requested(PolpCheckRequest.Started, "resume");
            return new PolpResumeSlot(PolpCheckRequest.Started, mine.Id, lockedUntil);
        }
        catch (Exception ex) when (ex is not OperationCanceledException || !ct.IsCancellationRequested)
        {
            PolpCheckMetrics.ControlError("queue", ex, logger);
            return Resume(PolpCheckRequest.ControlUnavailable);
        }
    }

    // Chamado num finally, inclusive quando o navegador desiste: a vaga é devolvida e o código de IP apagado.
    // Se o banco falhar aqui, o lease vence e a linha é expirada ou reprocessada como verificação comum.
    public static async Task FinishResumeAsync(AppDbContext db, PolpResumeSlot slot, string? error, ILogger? logger = null)
    {
        if (slot.Result != PolpCheckRequest.Started) return;
        try
        {
            var now = PolpInboxTime.Now(TimeProvider.System);
            await db.PolpWebhookEvents
                .Where(e => e.Id == slot.RowId && e.Status == PolpWebhookEventStatus.Processing && e.LockedUntil == slot.LockedUntil)
                .ExecuteUpdateAsync(u => u
                    .SetProperty(e => e.Status, error == null ? PolpWebhookEventStatus.Done : PolpWebhookEventStatus.Dead)
                    .SetProperty(e => e.Attempts, e => e.Attempts + 1)
                    .SetProperty(e => e.ProcessedAt, now)
                    .SetProperty(e => e.LockedUntil, (DateTime?)null)
                    .SetProperty(e => e.SourceKey, (string?)null)
                    .SetProperty(e => e.OwnerKey, (string?)null)
                    .SetProperty(e => e.LastError, error), CancellationToken.None);
            PolpCheckMetrics.Finished(error == null ? "done" : "failed");
        }
        catch (Exception ex)
        {
            PolpCheckMetrics.ControlError("resume_release", ex, logger);
        }
    }

    private static PolpWebhookEvent NewRow(PolpIntegration local, string dedupKey, string owner, string? sourceKey,
        PolpWebhookEventStatus status, DateTime? lockedUntil)
    {
        var received = PolpInboxTime.Now(TimeProvider.System);
        return new PolpWebhookEvent
        {
            Event = PolpInternalEvents.ConsentStatus,
            Resource = "consents",
            ResourceId = local.PolpIntegrationId.ToString("D"),
            Priority = PolpInboxPriority.Interactive,
            DedupKey = dedupKey,
            Status = status,
            LockedUntil = lockedUntil,
            NextAttemptAt = received,
            ReceivedAt = received,
            ExpiresAt = received + Validity,
            OwnerKey = owner,
            SourceKey = sourceKey
        };
    }

    // INSERT direto no Postgres: SaveChanges levaria junto alterações pendentes do contexto do chamador.
    internal static async Task InsertAsync(AppDbContext db, PolpWebhookEvent row, CancellationToken ct)
    {
        if (db.Database.IsNpgsql())
        {
            var status = row.Status.ToString();
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO "PolpWebhookEvents" ("Id", "Event", "Resource", "ResourceId", "DedupKey", "Status", "Priority", "Attempts",
                    "NextAttemptAt", "LockedUntil", "ReceivedAt", "ExpiresAt", "OwnerKey", "SourceKey")
                VALUES ({row.Id}, {row.Event}, {row.Resource}, {row.ResourceId}, {row.DedupKey}, {status}, {(int)row.Priority}, 0,
                    {row.NextAttemptAt}, {row.LockedUntil}, {row.ReceivedAt}, {row.ExpiresAt}, {row.OwnerKey}, {row.SourceKey})
                """, ct);
            return;
        }
        db.PolpWebhookEvents.Add(row);
        await db.SaveChangesAsync(ct);
        db.Entry(row).State = EntityState.Detached;
    }

    private static PolpResumeSlot Resume(PolpCheckRequest result)
    {
        PolpCheckMetrics.Requested(result, "resume");
        return new PolpResumeSlot(result);
    }

    public static async Task RequestPendingForUserAsync(AppDbContext db, Guid userId, string? sourceKey, int capacity, DateTime now,
        CancellationToken ct, ILogger? logger = null)
    {
        var pending = await db.PolpIntegrations.AsNoTracking()
            .Where(p => p.UserId == userId && p.Status == AwaitingStatus)
            .OrderByDescending(p => p.UpdatedAt)
            .Take(MaxPendingPerUser)
            .ToListAsync(ct);
        foreach (var local in pending) await RequestAsync(db, local, sourceKey, capacity, now, ct, logger);
    }

    private static long _lastCapacityLog;

    private static PolpCheckRequest Count(PolpCheckRequest result)
    {
        PolpCheckMetrics.Requested(result);
        return result;
    }

    public static Task<int> CountActivePendingAsync(AppDbContext db, Guid userId, DateTime now, CancellationToken ct)
    {
        var cutoff = now - PendingLifetime;
        return db.PolpIntegrations.CountAsync(p => p.UserId == userId && p.Status == AwaitingStatus && p.UpdatedAt > cutoff, ct);
    }

    // Itens independentes na inbox: uma falha de contas/cartões não pode impedir a descoberta de investimentos.
    public static async Task EnqueueAuthorisedAsync(AppDbContext db, IPolpInbox inbox, Guid consentId, Guid integrationId, CancellationToken ct)
    {
        await inbox.EnqueueAsync(new(PolpInternalEvents.Backfill, "consents", consentId.ToString("D"), null), ct);
        await inbox.EnqueueAsync(new(PolpInternalEvents.ConsentMetadata, "consents", consentId.ToString("D"), null), ct);
        if (await InvestmentHolder.AllowsIntegrationAsync(db, integrationId, ct))
            await inbox.EnqueueAsync(new(PolpInternalEvents.InvestmentDiscovery, "integrations", integrationId.ToString("D"), null), ct);
    }
}
