using System.Net;
using ControlFinance.API.Data;

namespace ControlFinance.API.Services;

public interface IPolpEventHandler
{
    Task HandleAsync(PolpInboxEvent evt, CancellationToken ct);
}

// Um evento por vez por faixa e por instância: quem controla o ritmo de chamadas à Polp é o
// PolpRequestBudget, compartilhado entre instâncias. A faixa interativa (reconhecer consentimentos,
// uma consulta curta) existe para nunca esperar atrás de um backfill longo da faixa Bulk.
public sealed class PolpInboxWorker(
    IServiceScopeFactory scopes,
    TimeProvider clock,
    ILogger<PolpInboxWorker> logger) : BackgroundService
{
    public static readonly TimeSpan Lease = TimeSpan.FromMinutes(5);
    public static readonly TimeSpan RenewEvery = TimeSpan.FromMinutes(1);
    public static readonly TimeSpan PollInterval = TimeSpan.FromSeconds(5);
    public static readonly TimeSpan ErrorDelay = TimeSpan.FromSeconds(30);
    public const int MaxAttempts = 8;
    public const int MaxErrorLength = 500;

    private static readonly TimeSpan[] RetryDelays =
    [
        TimeSpan.FromSeconds(30), TimeSpan.FromMinutes(2), TimeSpan.FromMinutes(10), TimeSpan.FromHours(1),
        TimeSpan.FromHours(6), TimeSpan.FromHours(6), TimeSpan.FromHours(6),
    ];

    public static TimeSpan RetryDelay(int attempts) => RetryDelays[Math.Clamp(attempts, 1, RetryDelays.Length) - 1];

    protected override Task ExecuteAsync(CancellationToken stoppingToken) =>
        Task.WhenAll(RunLaneAsync(PolpInboxLane.Bulk, stoppingToken), RunLaneAsync(PolpInboxLane.Interactive, stoppingToken));

    private async Task RunLaneAsync(PolpInboxLane lane, CancellationToken stoppingToken)
    {
        await Task.Yield();
        var consecutiveFailures = 0;
        while (!stoppingToken.IsCancellationRequested)
        {
            TimeSpan? delay = null;
            try
            {
                if (!await ProcessNextAsync(stoppingToken, lane)) delay = PollInterval;
                consecutiveFailures = 0;
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception ex)
            {
                logger.LogError("Falha no worker da inbox da Polp ({ErrorType})", ex.GetType().Name);
                consecutiveFailures = Math.Min(consecutiveFailures + 1, 5);
                delay = TimeSpan.FromSeconds(ErrorDelay.TotalSeconds * Math.Pow(2, consecutiveFailures - 1)
                    + Random.Shared.NextDouble() * 5);
            }

            if (delay is { } wait)
            {
                try { await Task.Delay(wait, clock, stoppingToken); }
                catch (OperationCanceledException) { return; }
            }
        }
    }

    /// <summary>Processa no máximo um evento. Devolve false se não havia nenhum disponível.</summary>
    public async Task<bool> ProcessNextAsync(CancellationToken stoppingToken, PolpInboxLane? lane = null)
    {
        ClaimedPolpEvent? claim;
        using (var scope = scopes.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            if (lane != PolpInboxLane.Bulk)
            {
                // Roda antes de cada claim e logo que o worker sobe: a verificação vencida (e o código de IP dela)
                // não espera a limpeza diária. Falhar aqui não impede o processamento da fila.
                try
                {
                    PolpCheckMetrics.Finished("expired", await PolpInboxStore.ExpireInteractiveAsync(db, PolpInboxTime.Now(clock), stoppingToken));
                }
                catch (Exception ex) when (!stoppingToken.IsCancellationRequested)
                {
                    PolpCheckMetrics.ControlError("cleanup", ex, logger);
                }
            }
            claim = (await PolpInboxStore.ClaimAsync(db, PolpInboxTime.Now(clock), Lease, 1, MaxAttempts, stoppingToken, lane)).FirstOrDefault();
        }
        if (claim is null) return false;
        if (IsInteractiveCheck(claim) && !claim.Dead) PolpCheckMetrics.Waited(PolpInboxTime.Now(clock) - claim.ReceivedAt);

        if (claim.Dead)
        {
            logger.LogError("Evento {EventId} da Polp ({Event}) descartado após {Attempts} tentativa(s): {Error}",
                claim.Id, claim.Event.Event, claim.Attempts, PolpInboxStore.LeaseExpiredError);
            return true;
        }

        using var renewal = CancellationTokenSource.CreateLinkedTokenSource(stoppingToken);
        var heartbeat = KeepLeaseAsync(claim, renewal.Token);

        Exception? failure = null;
        try
        {
            using var scope = scopes.CreateScope();
            using var callClass = PolpCallContext.Use(CallClassFor(claim.Event.Priority), singleAttempt: IsInteractiveCheck(claim));
            var handler = scope.ServiceProvider.GetRequiredService<IPolpEventHandler>();
            await handler.HandleAsync(claim.Event, stoppingToken);
        }
        catch (Exception ex)
        {
            failure = ex;
        }

        await renewal.CancelAsync();
        var lockedUntil = await heartbeat;

        // Finalização com CancellationToken.None: no desligamento o evento ainda precisa voltar
        // para a fila em vez de ficar preso em Processing até o lease vencer.
        using (var scope = scopes.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            await FinishAsync(db, claim, lockedUntil, failure, stoppingToken);
        }

        if (failure is not null && DatabaseFailure.IsTransient(failure))
            throw new InvalidOperationException("Banco indisponível durante o processamento da inbox.", failure);

        return true;
    }

    private async Task FinishAsync(AppDbContext db, ClaimedPolpEvent claim, DateTime lockedUntil, Exception? failure, CancellationToken stoppingToken)
    {
        var now = PolpInboxTime.Now(clock);
        var ct = CancellationToken.None;
        bool owned;

        if (failure is null)
        {
            var outcome = await PolpInboxStore.CompleteAsync(db, claim, lockedUntil, now, ct);
            owned = outcome != PolpInboxCompletion.LeaseLost;
            if (IsInteractiveCheck(claim)) PolpCheckMetrics.Finished("done");
        }
        else if (failure is OperationCanceledException && stoppingToken.IsCancellationRequested)
        {
            owned = await PolpInboxStore.ReleaseAsync(db, claim, lockedUntil, now, ct);
        }
        else if (IsInteractiveCheck(claim))
        {
            owned = await FinishCheckAsync(db, claim, lockedUntil, failure, now);
        }
        else
        {
            var attempts = claim.Attempts + 1;
            var error = Describe(failure);

            if (IsPermanent(failure) || attempts >= MaxAttempts)
            {
                owned = await PolpInboxStore.DeadAsync(db, claim, lockedUntil, attempts, now, error, ct);
                logger.LogError("Evento {EventId} da Polp ({Event}) descartado após {Attempts} tentativa(s): {Error}",
                    claim.Id, claim.Event.Event, attempts, error);
            }
            else
            {
                var nextAttempt = now + RetryDelay(attempts);
                if (failure is PolpRateLimitedException limited && limited.RetryAt > nextAttempt) nextAttempt = limited.RetryAt;
                if (failure is ControlFinance.API.Services.Investments.InvestmentSyncDeferredException pending && pending.RetryAt > nextAttempt) nextAttempt = pending.RetryAt;
                owned = await PolpInboxStore.RetryAsync(db, claim, lockedUntil, attempts, nextAttempt, error, ct);
                logger.LogWarning("Evento {EventId} da Polp ({Event}) falhou na tentativa {Attempts}: {Error}",
                    claim.Id, claim.Event.Event, attempts, error);
            }
        }

        if (!owned)
            logger.LogWarning("Evento {EventId} da Polp: lease perdido antes de finalizar; outra execução assumiu", claim.Id);
    }

    private async Task<DateTime> KeepLeaseAsync(ClaimedPolpEvent claim, CancellationToken stop)
    {
        var lockedUntil = claim.LockedUntil;
        try
        {
            while (true)
            {
                await Task.Delay(RenewEvery, clock, stop);
                try
                {
                    using var scope = scopes.CreateScope();
                    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                    var renewed = await PolpInboxStore.RenewAsync(db, claim, lockedUntil, PolpInboxTime.Now(clock) + Lease, stop);
                    if (renewed is null) return lockedUntil;
                    lockedUntil = renewed.Value;
                }
                catch (Exception ex) when (ex is not OperationCanceledException)
                {
                    logger.LogWarning("Falha ao renovar o lease do evento {EventId} da Polp ({ErrorType})", claim.Id, ex.GetType().Name);
                }
            }
        }
        catch (OperationCanceledException)
        {
            return lockedUntil;
        }
    }

    private static bool IsInteractiveCheck(ClaimedPolpEvent claim) => claim.Event.Event == PolpInternalEvents.ConsentStatus;

    // Verificação interativa: esperar vaga no orçamento ou o circuito fechar não gasta tentativa; só falha
    // transitória repete, até PolpConsentStatusRequests.MaxAttempts no total, respeitando o intervalo mínimo
    // por consentimento; nada roda depois de ExpiresAt.
    private async Task<bool> FinishCheckAsync(AppDbContext db, ClaimedPolpEvent claim, DateTime lockedUntil, Exception failure, DateTime now)
    {
        var ct = CancellationToken.None;
        DateTime? deferUntil = failure switch
        {
            PolpCircuitOpenException open => open.RetryAt,
            PolpRateLimitedException { RequestWasSent: false } capacity => capacity.RetryAt,
            _ => null
        };
        var error = Describe(failure);

        if (deferUntil is { } until)
        {
            var next = until > now ? until : now + TimeSpan.FromSeconds(1);
            if (claim.ExpiresAt is { } expires && next >= expires)
            {
                PolpCheckMetrics.Finished("expired");
                return await PolpInboxStore.DeadAsync(db, claim, lockedUntil, claim.Attempts, now, PolpConsentStatusRequests.ExpiredError, ct);
            }
            PolpCheckMetrics.Finished("deferred");
            return await PolpInboxStore.RetryAsync(db, claim, lockedUntil, claim.Attempts, next, error, ct);
        }

        var attempts = claim.Attempts + 1;
        var retryAt = now + PolpConsentStatusRequests.MinInterval;
        if (failure is PolpRateLimitedException limited && limited.RetryAt > retryAt) retryAt = limited.RetryAt;
        if (IsPermanent(failure) || attempts >= PolpConsentStatusRequests.MaxAttempts
            || (claim.ExpiresAt is { } validUntil && retryAt >= validUntil))
        {
            PolpCheckMetrics.Finished("failed");
            logger.LogWarning("Verificação {EventId} de consentimento encerrada após {Attempts} tentativa(s): {Error}", claim.Id, attempts, error);
            return await PolpInboxStore.DeadAsync(db, claim, lockedUntil, attempts, now, error, ct);
        }
        return await PolpInboxStore.RetryAsync(db, claim, lockedUntil, attempts, retryAt, error, ct);
    }

    public static PolpCallClass CallClassFor(PolpInboxPriority priority) => priority switch
    {
        PolpInboxPriority.Interactive => PolpCallClass.Interactive,
        PolpInboxPriority.High => PolpCallClass.Sync,
        _ => PolpCallClass.Maintenance
    };

    public static bool IsPermanent(Exception ex) =>
        ex is PolpPermanentException
        || ex is HttpRequestException { StatusCode: HttpStatusCode.NotFound };

    // Só tipo, status HTTP e mensagens escritas por nós: mensagem de exceção de terceiros pode
    // trazer trecho do corpo da Polp ou valor de coluna.
    public static string Describe(Exception ex)
    {
        var text = ex switch
        {
            PolpPermanentException or PolpResourceNotReadyException => $"{ex.GetType().Name}: {ex.Message}",
            HttpRequestException { StatusCode: { } status } => $"{ex.GetType().Name} HTTP {(int)status}",
            _ => ex.GetType().Name
        };
        return text.Length <= MaxErrorLength ? text : text[..MaxErrorLength];
    }
}
