using System.Collections.Concurrent;
using System.Diagnostics.Metrics;

namespace ControlFinance.API.Services;

// Medidor "ControlFinance.Polp", lido por qualquer coletor de System.Diagnostics.Metrics (dotnet-counters,
// OpenTelemetry). Etiquetas só com valores fixos e de baixa cardinalidade: nunca id de usuário, de
// consentimento, instituição, IP ou HMAC. Registrar uma métrica nunca consulta a Polp nem o banco.
public static class PolpCheckMetrics
{
    public const string MeterName = "ControlFinance.Polp";
    private static readonly Meter Meter = new(MeterName);

    private static readonly Counter<long> RequestedCounter = Meter.CreateCounter<long>(
        "controlfinance.polp.consent_checks.requested", description: "Pedidos de verificação interativa e de retomada, por resultado.");
    private static readonly Counter<long> FinishedCounter = Meter.CreateCounter<long>(
        "controlfinance.polp.consent_checks.finished", description: "Verificações interativas encerradas, por resultado.");
    private static readonly Histogram<long> QueueDepth = Meter.CreateHistogram<long>(
        "controlfinance.polp.consent_checks.queue_depth", description: "Verificações aguardando ou em andamento, medidas a cada pedido aceito na fila.");
    private static readonly Histogram<long> OwnerShare = Meter.CreateHistogram<long>(
        "controlfinance.polp.consent_checks.owner_share", description: "Verificações do mesmo usuário já na fila, medidas a cada pedido.");
    private static readonly Histogram<long> SourceShare = Meter.CreateHistogram<long>(
        "controlfinance.polp.consent_checks.source_share", description: "Verificações da mesma origem de rede já na fila, medidas a cada pedido.");
    private static readonly Histogram<double> WaitTime = Meter.CreateHistogram<double>(
        "controlfinance.polp.consent_checks.wait", unit: "ms", description: "Espera na fila até o início do processamento.");
    private static readonly Counter<long> BudgetCounter = Meter.CreateCounter<long>(
        "controlfinance.polp.budget.reservations", description: "Vagas do orçamento da Polp, por classe, rota e resultado.");
    private static readonly Histogram<double> BudgetWait = Meter.CreateHistogram<double>(
        "controlfinance.polp.budget.wait", unit: "ms", description: "Espera por vaga no orçamento, por classe.");
    private static readonly Counter<long> CallsCounter = Meter.CreateCounter<long>(
        "controlfinance.polp.calls", description: "Tentativas HTTP à Polp, por classe e resultado.");
    private static readonly Counter<long> CircuitCounter = Meter.CreateCounter<long>(
        "controlfinance.polp.circuit", description: "Transições do circuit breaker das verificações interativas.");
    private static readonly Counter<long> ConnectCounter = Meter.CreateCounter<long>(
        "controlfinance.polp.connect", description: "Tentativas de conexão bancária, por resultado.");
    private static readonly Counter<long> ControlErrors = Meter.CreateCounter<long>(
        "controlfinance.polp.control_errors", description: "Falhas dos controles compartilhados (orçamento, fila, circuito, limpeza).");

    private static readonly ConcurrentDictionary<string, long> LastLog = new();

    public static void Requested(PolpCheckRequest result, string kind = "check") =>
        RequestedCounter.Add(1, new("result", result.ToString()), new("kind", kind));

    public static void Finished(string result, long count = 1)
    {
        if (count > 0) FinishedCounter.Add(count, new KeyValuePair<string, object?>("result", result));
    }

    public static void Queue(long depth, long ownerShare, long sourceShare)
    {
        QueueDepth.Record(depth);
        OwnerShare.Record(ownerShare);
        SourceShare.Record(sourceShare);
    }

    public static void Waited(TimeSpan wait) => WaitTime.Record(Math.Max(0, wait.TotalMilliseconds));

    public static void Budget(PolpCallClass callClass, string route, string outcome, TimeSpan? waited = null)
    {
        BudgetCounter.Add(1, new("class", callClass.ToString()), new("route", route), new("outcome", outcome));
        if (waited is { } w) BudgetWait.Record(w.TotalMilliseconds, new KeyValuePair<string, object?>("class", callClass.ToString()));
    }

    public static void Call(PolpCallClass callClass, string outcome) =>
        CallsCounter.Add(1, new("class", callClass.ToString()), new("outcome", outcome));

    public static string CallOutcome(int status) => status switch
    {
        429 => "rate_limited",
        >= 500 => "provider_error",
        >= 400 => "rejected",
        _ => "success"
    };

    public static void Circuit(string transition) =>
        CircuitCounter.Add(1, new KeyValuePair<string, object?>("transition", transition));

    public static void Connect(string result) =>
        ConnectCounter.Add(1, new KeyValuePair<string, object?>("result", result));

    // Um log por componente por minuto e por instância: falha repetida do banco não pode inundar o log.
    public static void ControlError(string component, Exception ex, ILogger? logger)
    {
        ControlErrors.Add(1, new KeyValuePair<string, object?>("component", component));
        var now = Environment.TickCount64;
        var last = LastLog.GetOrAdd(component, now - 60_001);
        if (now - last < 60_000 || !LastLog.TryUpdate(component, now, last)) return;
        logger?.LogWarning("Controle compartilhado da Polp indisponível ({Component}, {ErrorType})", component, ex.GetType().Name);
    }
}
