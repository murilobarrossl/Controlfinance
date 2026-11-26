using ControlFinance.API.Data;

namespace ControlFinance.API.Services;

public enum PolpCallClass
{
    Interactive,
    Sync,
    Maintenance
}

public static class PolpCallContext
{
    private sealed record State(PolpCallClass Class, bool SingleAttempt);

    private static readonly AsyncLocal<State?> Current = new();

    public static PolpCallClass? Class => Current.Value?.Class;

    public static bool SingleAttempt => Current.Value?.SingleAttempt == true;

    // SingleAttempt: quem repete é a fila (tentativas contadas no banco); repetir também no handler
    // multiplicaria as chamadas à Polp.
    public static IDisposable Use(PolpCallClass callClass, bool singleAttempt = false)
    {
        var previous = Current.Value;
        Current.Value = new State(callClass, singleAttempt);
        return new Restore(previous);
    }

    private sealed class Restore(State? previous) : IDisposable
    {
        public void Dispose() => Current.Value = previous;
    }
}

// Limites documentados em polp.com.br/docs/celcoin/rate-limits (por x-api-client, somando todos os
// usuários): 10 req/s e 240 req/min no global; 30 req/min em cada rota de detalhe e no balance/sync.
// Margem de 80% e fatia interativa de até 50% aprovadas pelo dono em 2026-11-24.
public sealed class PolpRequestBudget(IServiceScopeFactory scopes, TimeProvider clock, IHttpContextAccessor? http = null,
    ILogger<PolpRequestBudget>? logger = null)
{
    public const double Margin = 0.8;
    public const double InteractiveShare = 0.5;
    public static readonly TimeSpan GlobalSpacing = TimeSpan.FromMinutes(1) / (240 * Margin);
    public const int GlobalBurst = 4;
    public static readonly TimeSpan InteractiveSpacing = GlobalSpacing / InteractiveShare;
    public const int InteractiveBurst = 3;
    public static readonly TimeSpan RouteSpacing = TimeSpan.FromMinutes(1) / (30 * Margin);
    public const int RouteBurst = 3;

    public static readonly TimeSpan RequestMaxWait = TimeSpan.FromSeconds(5);
    public static readonly TimeSpan BackgroundMaxWait = TimeSpan.FromMinutes(1);

    public const string GlobalKey = "budget:global";
    public const string InteractiveKey = "budget:interactive";
    public const string RoutePrefix = "budget:route:";

    // balance/sync fica com PolpBalanceSyncLimiter, que já reserva a cota dessa rota antes da chamada.
    private static readonly HashSet<string> DetailRoutes =
    [
        "accounts", "credit-cards", "bills", "loans", "financings", "bank-fixed-incomes",
        "credit-fixed-incomes", "funds", "treasure-titles", "variable-incomes",
    ];

    public PolpCallClass Classify() =>
        PolpCallContext.Class ?? (http?.HttpContext is not null ? PolpCallClass.Interactive : PolpCallClass.Maintenance);

    // Sincronização e manutenção só usam o que sobra de folga na rajada global: a mesma vaga, quando
    // disputada, fica com a chamada interativa.
    private static int GlobalBurstFor(PolpCallClass callClass) => callClass switch
    {
        PolpCallClass.Interactive => GlobalBurst,
        PolpCallClass.Sync => GlobalBurst - 1,
        _ => GlobalBurst - 2
    };

    public static string? RouteKey(HttpRequestMessage request)
    {
        if (request.Method != HttpMethod.Get || request.RequestUri is not { IsAbsoluteUri: true } uri) return null;
        var segments = uri.AbsolutePath.Trim('/').Split('/');
        var start = Array.IndexOf(segments, "v2");
        if (start < 0) return null;
        start++;
        if (start < segments.Length && segments[start] == "sandbox") start++;
        return segments.Length - start == 2 && DetailRoutes.Contains(segments[start]) ? RoutePrefix + segments[start] : null;
    }

    public async Task ReserveAsync(HttpRequestMessage request, CancellationToken ct)
    {
        var callClass = Classify();
        var limits = new List<(string, TimeSpan, int)>(3);
        var routeKey = RouteKey(request);
        var routeTag = routeKey is null ? "global" : routeKey[RoutePrefix.Length..];
        if (routeKey is { } route) limits.Add((route, RouteSpacing, RouteBurst));
        if (callClass == PolpCallClass.Interactive) limits.Add((InteractiveKey, InteractiveSpacing, InteractiveBurst));
        limits.Add((GlobalKey, GlobalSpacing, GlobalBurstFor(callClass)));

        var maxWait = (PolpCallContext.Class is null && callClass == PolpCallClass.Interactive) || PolpCallContext.SingleAttempt
            ? RequestMaxWait
            : BackgroundMaxWait;
        var started = clock.GetUtcNow().UtcDateTime;
        var deadline = started + maxWait;
        var waited = false;
        while (true)
        {
            var now = clock.GetUtcNow().UtcDateTime;
            TimeSpan? wait;
            // Sem o controle compartilhado não há como saber se cabe mais uma chamada: falha fechado, sem
            // chamar a Polp, para que uma pane do banco não vire rajada de 429 para todos os usuários.
            try
            {
                using var scope = scopes.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                wait = await PersistentRateLimit.TryAcquireAllAsync(db, limits, now, ct);
            }
            catch (Exception ex) when (ex is not OperationCanceledException || !ct.IsCancellationRequested)
            {
                PolpCheckMetrics.ControlError("budget", ex, logger);
                throw;
            }
            if (wait is not { } delay)
            {
                PolpCheckMetrics.Budget(callClass, routeTag, waited ? "granted_after_wait" : "granted", now - started);
                return;
            }
            if (now + delay > deadline)
            {
                PolpCheckMetrics.Budget(callClass, routeTag, "denied", now - started);
                throw new PolpRateLimitedException(now + delay, requestWasSent: false);
            }
            waited = true;
            await Task.Delay(delay + TimeSpan.FromMilliseconds(Random.Shared.Next(0, 50)), clock, ct);
        }
    }
}
