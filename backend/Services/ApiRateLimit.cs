using System.Diagnostics.Metrics;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;
using Npgsql;

namespace ControlFinance.API.Services;

public enum RateLimitBand { Read, Write, Heavy, Investments, Polp, Priority, Anonymous, Webhook, Stream }

[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method)]
public sealed class RateLimitBandAttribute(RateLimitBand band) : Attribute
{
    public RateLimitBand Band { get; } = band;
}

// Busca e ordenação por nome ou valor decifram o histórico inteiro em memória; sem esses parâmetros a mesma rota
// é uma leitura comum.
[AttributeUsage(AttributeTargets.Method)]
public sealed class EncryptedScanAttribute : Attribute;

// Nenhuma rota fica sem teto. Três camadas, todas em memória de cada instância (proteção de capacidade, custo
// zero no banco; um contador no Postgres para proteger o Postgres seria circular): janela por usuário (ou por
// origem, sem sessão), concorrência por usuário e filas globais. A fila "http" fica abaixo do pool do Npgsql e
// não inclui as filas de prioridade (logout, revogação, exclusão) nem a do webhook, que têm tetos próprios: um
// pico de leituras não impede uma revogação, e nenhuma das três esgota as conexões dos workers e do sync.
// Limites de negócio que não podem zerar num reinício (Polp, login, conexão) continuam persistentes onde já estão.
public static class ApiRateLimit
{
    public sealed class BandOptions
    {
        public int PermitsPerWindow { get; set; }
        public int WindowSeconds { get; set; } = 60;
        public int PerUserConcurrency { get; set; }
        public int PerUserQueue { get; set; }
    }

    public sealed class LaneOptions
    {
        public int Concurrency { get; set; }
        public int Queue { get; set; }
    }

    // Valores provisórios até o dimensionamento da hospedagem; todos sobrescritos por RateLimiting:Api.
    public sealed class Options
    {
        public BandOptions Read { get; set; } = new() { PermitsPerWindow = 240, PerUserConcurrency = 8, PerUserQueue = 32 };
        public BandOptions Write { get; set; } = new() { PermitsPerWindow = 60, PerUserConcurrency = 4, PerUserQueue = 16 };
        public BandOptions Heavy { get; set; } = new() { PermitsPerWindow = 30, PerUserConcurrency = 2, PerUserQueue = 4 };
        // A janela de 120/min das leituras de Investimentos continua na política própria (InvestmentReadRateLimit).
        public BandOptions Investments { get; set; } = new() { PermitsPerWindow = 0, PerUserConcurrency = 6, PerUserQueue = 32 };
        public BandOptions Polp { get; set; } = new() { PermitsPerWindow = 60, PerUserConcurrency = 2, PerUserQueue = 8 };
        public BandOptions Priority { get; set; } = new() { PermitsPerWindow = 30, PerUserConcurrency = 2, PerUserQueue = 8 };
        public BandOptions Anonymous { get; set; } = new() { PermitsPerWindow = 300, PerUserConcurrency = 16, PerUserQueue = 32 };
        public BandOptions Webhook { get; set; } = new() { PermitsPerWindow = 0, PerUserConcurrency = 0, PerUserQueue = 0 };
        // Stream SSE: fica aberto, então ocupa vaga só na própria faixa e na própria fila, nunca nas leituras do usuário
        // nem na fila http. A concorrência por usuário é o teto de abas abertas; a janela limita reconexões.
        public BandOptions Stream { get; set; } = new() { PermitsPerWindow = 30, PerUserConcurrency = 6, PerUserQueue = 0 };
        public LaneOptions Http { get; set; } = new() { Concurrency = 64, Queue = 512 };
        public LaneOptions HeavyLane { get; set; } = new() { Concurrency = 8, Queue = 16 };
        public LaneOptions PriorityLane { get; set; } = new() { Concurrency = 8, Queue = 32 };
        public LaneOptions WebhookLane { get; set; } = new() { Concurrency = 16, Queue = 64 };
        public LaneOptions StreamLane { get; set; } = new() { Concurrency = 1000, Queue = 0 };
        public int WorkerConnectionReserve { get; set; } = 8;

        public BandOptions For(RateLimitBand band) => band switch
        {
            RateLimitBand.Read => Read,
            RateLimitBand.Write => Write,
            RateLimitBand.Heavy => Heavy,
            RateLimitBand.Investments => Investments,
            RateLimitBand.Polp => Polp,
            RateLimitBand.Priority => Priority,
            RateLimitBand.Anonymous => Anonymous,
            RateLimitBand.Stream => Stream,
            _ => Webhook,
        };
    }

    public const string MeterName = "ControlFinance.Api";
    private static readonly Meter Meter = new(MeterName);
    private static readonly Counter<long> RejectedCounter = Meter.CreateCounter<long>(
        "controlfinance.api.rate_limit.rejected", description: "Requisições recusadas pelos limites da API, por faixa e motivo.");
    private static readonly object BandKey = new();

    public static Options Load(IConfiguration configuration) =>
        configuration.GetSection("RateLimiting:Api").Get<Options>() ?? new Options();

    public static string Identity(HttpContext context)
    {
        var user = context.User.FindFirstValue(JwtRegisteredClaimNames.Sub) ?? context.User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (user is not null) return $"u:{user}";
        var address = context.Connection.RemoteIpAddress;
        return address is null ? "s:unknown" : $"s:{NetworkSource.Normalize(address)}";
    }

    public static RateLimitBand Band(HttpContext context)
    {
        if (context.Items.TryGetValue(BandKey, out var cached) && cached is RateLimitBand known) return known;
        var band = Classify(context);
        context.Items[BandKey] = band;
        return band;
    }

    private static RateLimitBand Classify(HttpContext context)
    {
        var endpoint = context.GetEndpoint();
        var authenticated = context.User.Identity?.IsAuthenticated == true;
        RateLimitBand band;
        if (endpoint?.Metadata.GetMetadata<RateLimitBandAttribute>() is { } declared) band = declared.Band;
        else if (InvestmentReadRateLimit.AppliesTo(context)) band = RateLimitBand.Investments;
        else if (!authenticated) band = RateLimitBand.Anonymous;
        else band = HttpMethods.IsGet(context.Request.Method) || HttpMethods.IsHead(context.Request.Method) ? RateLimitBand.Read : RateLimitBand.Write;

        if (band is RateLimitBand.Read && endpoint?.Metadata.GetMetadata<EncryptedScanAttribute>() is not null && IsEncryptedScan(context.Request))
            band = RateLimitBand.Heavy;
        return band;
    }

    public static bool IsEncryptedScan(HttpRequest request)
    {
        var sortBy = request.Query["sortBy"].ToString();
        return !string.IsNullOrWhiteSpace(request.Query["search"].ToString())
            || string.Equals(sortBy, "name", StringComparison.OrdinalIgnoreCase)
            || string.Equals(sortBy, "amount", StringComparison.OrdinalIgnoreCase);
    }

    private static string Lane(RateLimitBand band) => band switch
    {
        RateLimitBand.Webhook => "lane:webhook",
        RateLimitBand.Priority => "lane:priority",
        RateLimitBand.Stream => "lane:stream",
        _ => "lane:http",
    };

    public static PartitionedRateLimiter<HttpContext> WindowLimiter(Options options) =>
        PartitionedRateLimiter.Create<HttpContext, string>(context =>
        {
            var band = Band(context);
            var limits = options.For(band);
            if (limits.PermitsPerWindow <= 0) return RateLimitPartition.GetNoLimiter("window:none");
            return RateLimitPartition.GetSlidingWindowLimiter($"window:{band}:{Identity(context)}", _ => new SlidingWindowRateLimiterOptions
            {
                PermitLimit = limits.PermitsPerWindow,
                Window = TimeSpan.FromSeconds(Math.Max(1, limits.WindowSeconds)),
                SegmentsPerWindow = 6,
                QueueLimit = 0,
            });
        });

    public static PartitionedRateLimiter<HttpContext> UserConcurrencyLimiter(Options options) =>
        PartitionedRateLimiter.Create<HttpContext, string>(context =>
        {
            var band = Band(context);
            var limits = options.For(band);
            if (limits.PerUserConcurrency <= 0) return RateLimitPartition.GetNoLimiter("user:none");
            return RateLimitPartition.GetConcurrencyLimiter($"user:{band}:{Identity(context)}", _ => new ConcurrencyLimiterOptions
            {
                PermitLimit = limits.PerUserConcurrency,
                QueueLimit = Math.Max(0, limits.PerUserQueue),
                QueueProcessingOrder = QueueProcessingOrder.OldestFirst,
            });
        });

    public static PartitionedRateLimiter<HttpContext> LaneLimiter(Options options) =>
        PartitionedRateLimiter.Create<HttpContext, string>(context =>
        {
            var lane = Lane(Band(context));
            var limits = lane switch
            {
                "lane:webhook" => options.WebhookLane,
                "lane:priority" => options.PriorityLane,
                "lane:stream" => options.StreamLane,
                _ => options.Http,
            };
            return RateLimitPartition.GetConcurrencyLimiter(lane, _ => new ConcurrencyLimiterOptions
            {
                PermitLimit = Math.Max(1, limits.Concurrency),
                QueueLimit = Math.Max(0, limits.Queue),
                QueueProcessingOrder = QueueProcessingOrder.OldestFirst,
            });
        });

    public static PartitionedRateLimiter<HttpContext> HeavyLaneLimiter(Options options) =>
        PartitionedRateLimiter.Create<HttpContext, string>(context => Band(context) != RateLimitBand.Heavy
            ? RateLimitPartition.GetNoLimiter("heavy:none")
            : RateLimitPartition.GetConcurrencyLimiter("lane:heavy", _ => new ConcurrencyLimiterOptions
            {
                PermitLimit = Math.Max(1, options.HeavyLane.Concurrency),
                QueueLimit = Math.Max(0, options.HeavyLane.Queue),
                QueueProcessingOrder = QueueProcessingOrder.OldestFirst,
            }));

    public enum Rejection { Window, UserConcurrency, Capacity }

    // A janela deslizante não informa RetryAfter na recusa: o motivo sai de qual fila encheu. Fila global cheia é
    // falta de capacidade (503); por usuário, excesso de quem pediu (429).
    public static Rejection Classify(RateLimiterStatistics? userConcurrency, RateLimiterStatistics? lane, RateLimiterStatistics? heavyLane,
        int userQueue, int laneQueue, int heavyQueue)
    {
        static bool Full(RateLimiterStatistics? stats, int queue) => stats is { CurrentAvailablePermits: 0 } && stats.CurrentQueuedCount >= queue;
        if (Full(lane, laneQueue) || Full(heavyLane, heavyQueue)) return Rejection.Capacity;
        if (Full(userConcurrency, userQueue)) return Rejection.UserConcurrency;
        return Rejection.Window;
    }

    public static IServiceCollection AddApiRateLimit(this IServiceCollection services, IConfiguration configuration)
    {
        var options = Load(configuration);
        var window = WindowLimiter(options);
        var user = UserConcurrencyLimiter(options);
        var lane = LaneLimiter(options);
        var heavy = HeavyLaneLimiter(options);
        return services.AddRateLimiter(rate =>
        {
            // A janela vem por último: só consome vaga a requisição que as filas de concorrência já admitiram. Na ordem
            // inversa, cada recusa por concorrência (e a nova tentativa do middleware pela fila) gastava a janela do usuário.
            rate.GlobalLimiter = PartitionedRateLimiter.CreateChained(user, lane, heavy, window);
            rate.OnRejected = async (rejected, ct) =>
            {
                var context = rejected.HttpContext;
                var band = Band(context);
                var limits = options.For(band);
                var laneQueue = band switch
                {
                    RateLimitBand.Webhook => options.WebhookLane.Queue,
                    RateLimitBand.Priority => options.PriorityLane.Queue,
                    RateLimitBand.Stream => options.StreamLane.Queue,
                    _ => options.Http.Queue,
                };
                var reason = Classify(user.GetStatistics(context), lane.GetStatistics(context), heavy.GetStatistics(context),
                    limits.PerUserQueue, laneQueue, options.HeavyLane.Queue);
                var seconds = reason switch
                {
                    Rejection.Capacity => 5,
                    Rejection.UserConcurrency => 2,
                    _ => rejected.Lease.TryGetMetadata(MetadataName.RetryAfter, out var after)
                        ? Math.Max(1, (int)Math.Ceiling(after.TotalSeconds))
                        : Math.Max(1, (int)Math.Ceiling(Math.Max(1, limits.WindowSeconds) / 6.0)),
                };
                var tag = reason switch { Rejection.Capacity => "capacity", Rejection.UserConcurrency => "user_concurrency", _ => "window" };
                RejectedCounter.Add(1, new KeyValuePair<string, object?>("band", band.ToString()), new KeyValuePair<string, object?>("reason", tag));
                if (band == RateLimitBand.Investments)
                    InvestmentMetrics.Rejected(reason switch { Rejection.Capacity => "global_concurrency", Rejection.UserConcurrency => "user_concurrency", _ => "user_window" }, context);
                if (reason == Rejection.Capacity)
                    context.RequestServices.GetRequiredService<ILoggerFactory>().CreateLogger(typeof(ApiRateLimit))
                        .LogWarning("Capacidade da API esgotada na faixa {Band}: requisição recusada.", band);

                var status = reason == Rejection.Capacity ? StatusCodes.Status503ServiceUnavailable : StatusCodes.Status429TooManyRequests;
                var (code, message) = reason == Rejection.Capacity
                    ? ("capacity", "Muitos acessos neste momento. Tente de novo em instantes.")
                    : ("rate_limited", "Muitas solicitações em pouco tempo. Tente de novo em instantes.");
                context.Response.StatusCode = status;
                context.Response.Headers.RetryAfter = seconds.ToString();
                await context.Response.WriteAsJsonAsync(new { code, message, retryAfterSeconds = seconds }, ct);
            };
        });
    }

    // Os três tetos globais somados mais a reserva dos workers precisam caber no pool: senão um pico de HTTP pode
    // deixar webhooks, fila e sync sem conexão.
    public static void WarnIfAbovePool(Options options, string connectionString, ILogger logger)
    {
        var pool = new NpgsqlConnectionStringBuilder(connectionString).MaxPoolSize;
        var needed = options.Http.Concurrency + options.PriorityLane.Concurrency + options.WebhookLane.Concurrency + options.WorkerConnectionReserve;
        if (needed > pool)
            logger.LogWarning("RateLimiting:Api soma {Needed} requisições simultâneas mais reserva dos workers, acima do pool de {Pool} conexões: ajuste RateLimiting:Api ou Database:MaxPoolSize.", needed, pool);
    }
}
