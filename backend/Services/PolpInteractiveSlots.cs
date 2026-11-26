using ControlFinance.API.Data;
using ControlFinance.API.Models;
using Microsoft.EntityFrameworkCore;

namespace ControlFinance.API.Services;

// Uma só regra de capacidade para tudo que o usuário dispara contra a Polp (verificação, retomada, criação de
// consentimento, saldo): cada operação ocupa uma linha da fila interativa (PolpWebhookEvents, prioridade -1)
// enquanto roda, e a vez é a de PolpInboxStore.Turns, por usuário e por origem de rede. Sob disputa (alguém
// esperando com vez menor, ou o orçamento interativo ou o da rota sem vaga imediata), quem já tem uma operação
// em andamento cede a vez; sem disputa, nada muda. As operações síncronas (criação e saldo) nunca esperam na
// fila: ou entram, ou recebem "tente em instantes".
public static class PolpInteractiveSlots
{
    public sealed record Slot(bool Acquired, Guid RowId = default, DateTime LockedUntil = default, bool ControlFailed = false);

    public static async Task<bool> MustYieldAsync(AppDbContext db, IReadOnlyCollection<PolpWebhookEvent> active, Guid id,
        string? ownerKey, string? sourceKey, DateTime lockedUntil, (string Key, TimeSpan Spacing, int Burst)? routeLimit,
        DateTime now, CancellationToken ct)
    {
        var simulated = active.Where(e => e.Id != id).Append(new PolpWebhookEvent
        {
            Id = id, Priority = PolpInboxPriority.Interactive, Status = PolpWebhookEventStatus.Processing,
            LockedUntil = lockedUntil, NextAttemptAt = now, OwnerKey = ownerKey, SourceKey = sourceKey
        }).ToList();
        var turns = PolpInboxStore.Turns(simulated, now);
        var mine = turns[id];
        if (simulated.Any(e => e.Id != id && e.Status == PolpWebhookEventStatus.Pending && PolpInboxStore.IsEligible(e, now) && turns[e.Id] < mine))
            return true;
        if (mine == 1) return false;
        if (await SaturatedAsync(db, PolpRequestBudget.InteractiveKey, PolpRequestBudget.InteractiveSpacing, PolpRequestBudget.InteractiveBurst, now, ct))
            return true;
        return routeLimit is { } route && await SaturatedAsync(db, route.Key, route.Spacing, route.Burst, now, ct);
    }

    // Sem vaga imediata no GCRA (a mesma conta de PersistentRateLimit, só leitura).
    private static async Task<bool> SaturatedAsync(AppDbContext db, string key, TimeSpan spacing, int burst, DateTime now, CancellationToken ct)
    {
        var tolerance = spacing * (Math.Max(1, burst) - 1);
        return await db.PolpApiCooldowns.AsNoTracking().AnyAsync(x => x.ClientKey == key && x.RetryAt > now + tolerance, ct);
    }

    public static async Task<Slot> TryAcquireAsync(AppDbContext db, string kind, Guid userId, string? sourceKey, TimeSpan lease,
        (string Key, TimeSpan Spacing, int Burst)? routeLimit, DateTime now, CancellationToken ct, ILogger? logger = null)
    {
        try
        {
            await using var tx = await PolpConsentStatusRequests.LockQueueAsync(db, now, ct);
            var active = await PolpInboxStore.ActiveInteractiveAsync(db, ct);
            var received = PolpInboxTime.Now(TimeProvider.System);
            var lockedUntil = received + lease;
            var owner = PolpConsentStatusRequests.OwnerKey(userId);
            var row = new PolpWebhookEvent
            {
                Event = PolpInternalEvents.InteractiveCall,
                Resource = kind,
                Priority = PolpInboxPriority.Interactive,
                DedupKey = Guid.NewGuid().ToString("N"),
                Status = PolpWebhookEventStatus.Processing,
                LockedUntil = lockedUntil,
                ExpiresAt = lockedUntil,
                NextAttemptAt = received,
                ReceivedAt = received,
                OwnerKey = owner,
                SourceKey = sourceKey
            };
            if (await MustYieldAsync(db, active, row.Id, owner, sourceKey, lockedUntil, routeLimit, now, ct))
            {
                PolpCheckMetrics.Requested(PolpCheckRequest.Yielded, kind);
                return new Slot(false);
            }
            await PolpConsentStatusRequests.InsertAsync(db, row, ct);
            await tx.CommitAsync(ct);
            PolpCheckMetrics.Requested(PolpCheckRequest.Started, kind);
            return new Slot(true, row.Id, lockedUntil);
        }
        catch (Exception ex) when (ex is not OperationCanceledException || !ct.IsCancellationRequested)
        {
            PolpCheckMetrics.ControlError("slots", ex, logger);
            PolpCheckMetrics.Requested(PolpCheckRequest.ControlUnavailable, kind);
            return new Slot(false, ControlFailed: true);
        }
    }

    // Em finally, inclusive em cancelamento: a linha é apagada (não tem valor de auditoria). Se falhar, o
    // prazo vence e a varredura de PolpInboxStore.ExpireInteractiveAsync a remove.
    public static async Task ReleaseAsync(AppDbContext db, Slot slot, ILogger? logger = null)
    {
        if (!slot.Acquired) return;
        try
        {
            await db.PolpWebhookEvents
                .Where(e => e.Id == slot.RowId && e.Status == PolpWebhookEventStatus.Processing && e.LockedUntil == slot.LockedUntil)
                .ExecuteDeleteAsync(CancellationToken.None);
        }
        catch (Exception ex)
        {
            PolpCheckMetrics.ControlError("slots_release", ex, logger);
        }
    }
}
