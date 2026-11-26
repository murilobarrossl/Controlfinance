using ControlFinance.API.Data;
using ControlFinance.API.Models;
using Microsoft.EntityFrameworkCore;

namespace ControlFinance.API.Services;

public enum PolpCircuitGate
{
    Closed,
    Probe
}

public sealed class PolpCircuitOpenException(DateTime retryAt) : Exception("Verificações interativas suspensas: a Polp está instável.")
{
    public DateTime RetryAt { get; } = retryAt;
}

// Parâmetros aprovados pelo dono em 2026-11-24. Só para verificações interativas de consentimento:
// webhooks, sincronização, revogação e exclusão não passam por aqui.
public static class PolpCheckCircuit
{
    public const string Name = "consent-check";
    public const int FailureThreshold = 10;
    public static readonly TimeSpan OpenFor = TimeSpan.FromSeconds(30);
    public static readonly TimeSpan ProbeLease = TimeSpan.FromMinutes(1);

    public static async Task<bool> IsOpenAsync(AppDbContext db, DateTime now, CancellationToken ct)
    {
        var state = await db.PolpCircuitStates.AsNoTracking().FirstOrDefaultAsync(x => x.Name == Name, ct);
        return state?.OpenUntil is { } until && (now < until || state.ProbeUntil > now);
    }

    public static async Task<PolpCircuitGate> EnterAsync(AppDbContext db, DateTime now, CancellationToken ct)
    {
        var state = await db.PolpCircuitStates.AsNoTracking().FirstOrDefaultAsync(x => x.Name == Name, ct);
        if (state?.OpenUntil is not { } until) return PolpCircuitGate.Closed;
        if (now < until) throw new PolpCircuitOpenException(until);

        var probeUntil = now + ProbeLease;
        var acquired = await db.PolpCircuitStates
            .Where(x => x.Name == Name && x.OpenUntil != null && x.OpenUntil <= now && (x.ProbeUntil == null || x.ProbeUntil < now))
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.ProbeUntil, probeUntil), ct);
        if (acquired == 1)
        {
            PolpCheckMetrics.Circuit("probe_started");
            return PolpCircuitGate.Probe;
        }
        throw new PolpCircuitOpenException(state.ProbeUntil is { } running && running > now ? running : now + OpenFor);
    }

    public static async Task RecordAvailableAsync(AppDbContext db, CancellationToken ct, ILogger? logger = null)
    {
        var closed = await db.PolpCircuitStates
            .Where(x => x.Name == Name && (x.OpenUntil != null || x.ProbeUntil != null))
            .ExecuteUpdateAsync(s => s
                .SetProperty(x => x.ConsecutiveFailures, 0)
                .SetProperty(x => x.OpenUntil, (DateTime?)null)
                .SetProperty(x => x.ProbeUntil, (DateTime?)null), ct);
        if (closed > 0)
        {
            PolpCheckMetrics.Circuit("closed");
            logger?.LogInformation("Verificações interativas da Polp retomadas: a sondagem respondeu");
            return;
        }
        await db.PolpCircuitStates.Where(x => x.Name == Name && x.ConsecutiveFailures > 0)
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.ConsecutiveFailures, 0), ct);
    }

    public static async Task RecordFailureAsync(AppDbContext db, PolpCircuitGate gate, DateTime now, CancellationToken ct, ILogger? logger = null)
    {
        await EnsureRowAsync(db, ct);
        var probe = gate == PolpCircuitGate.Probe;
        DateTime? openUntil = now + OpenFor;
        await db.PolpCircuitStates.Where(x => x.Name == Name)
            .ExecuteUpdateAsync(s => s
                .SetProperty(x => x.ConsecutiveFailures, x => x.ConsecutiveFailures + 1)
                .SetProperty(x => x.OpenUntil, x => probe || x.ConsecutiveFailures + 1 >= FailureThreshold ? openUntil : x.OpenUntil)
                .SetProperty(x => x.ProbeUntil, (DateTime?)null), ct);
        if (await db.PolpCircuitStates.AsNoTracking().AnyAsync(x => x.Name == Name && x.OpenUntil == openUntil, ct))
        {
            PolpCheckMetrics.Circuit(probe ? "probe_failed" : "opened");
            logger?.LogWarning("Verificações interativas da Polp suspensas por {Seconds} s: falhas seguidas de comunicação", (int)OpenFor.TotalSeconds);
        }
    }

    public static Task ReleaseProbeAsync(AppDbContext db, PolpCircuitGate gate, CancellationToken ct) =>
        gate != PolpCircuitGate.Probe
            ? Task.CompletedTask
            : db.PolpCircuitStates.Where(x => x.Name == Name).ExecuteUpdateAsync(s => s.SetProperty(x => x.ProbeUntil, (DateTime?)null), ct);

    // Só indisponibilidade real: rede, tempo esgotado e 5xx. Recusa, 404, validação e o próprio limite
    // de requisições (429, tratado pelo cooldown) mostram uma Polp que respondeu.
    public static bool IsOutage(Exception ex, CancellationToken ct) => ex switch
    {
        PolpRateLimitedException => false,
        TaskCanceledException => !ct.IsCancellationRequested,
        HttpRequestException http => http.StatusCode is null || (int)http.StatusCode >= 500,
        _ => false
    };

    public static bool IsProviderAnswer(Exception ex) =>
        ex is HttpRequestException { StatusCode: { } status } and not PolpRateLimitedException && (int)status < 500;

    private static async Task EnsureRowAsync(AppDbContext db, CancellationToken ct)
    {
        if (db.Database.IsNpgsql())
        {
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO "PolpCircuitStates" ("Name", "ConsecutiveFailures") VALUES ({Name}, 0)
                ON CONFLICT ("Name") DO NOTHING
                """, ct);
            return;
        }
        if (await db.PolpCircuitStates.AnyAsync(x => x.Name == Name, ct)) return;
        db.PolpCircuitStates.Add(new PolpCircuitState { Name = Name });
        await db.SaveChangesAsync(ct);
        db.ChangeTracker.Clear();
    }
}
