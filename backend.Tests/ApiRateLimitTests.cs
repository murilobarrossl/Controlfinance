using System.Net;
using System.Security.Claims;
using System.Threading.RateLimiting;
using ControlFinance.API.Services;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Configuration;

namespace ControlFinance.API.Tests;

public class ApiRateLimitTests
{
    private static Endpoint Plain(string name = "rota") => new(null, new EndpointMetadataCollection(), name);
    private static Endpoint With(params object[] metadata) => new(null, new EndpointMetadataCollection(metadata), "rota");

    private static HttpContext Request(string? userId, Endpoint? endpoint = null, string method = "GET", string ip = "203.0.113.7", string query = "")
    {
        var context = new DefaultHttpContext();
        context.Connection.RemoteIpAddress = IPAddress.Parse(ip);
        context.Request.Method = method;
        context.Request.QueryString = new QueryString(query);
        if (userId is not null) context.User = new ClaimsPrincipal(new ClaimsIdentity([new Claim("sub", userId)], "test"));
        context.SetEndpoint(endpoint ?? Plain());
        return context;
    }

    [Fact]
    public void Classifica_cada_rota_na_sua_faixa()
    {
        Assert.Equal(RateLimitBand.Read, ApiRateLimit.Band(Request("a")));
        Assert.Equal(RateLimitBand.Write, ApiRateLimit.Band(Request("a", method: "PUT")));
        Assert.Equal(RateLimitBand.Anonymous, ApiRateLimit.Band(Request(null, method: "POST")));
        Assert.Equal(RateLimitBand.Investments, ApiRateLimit.Band(Request("a", With(new EnableRateLimitingAttribute(InvestmentReadRateLimit.Policy)))));
        Assert.Equal(RateLimitBand.Webhook, ApiRateLimit.Band(Request(null, With(new RateLimitBandAttribute(RateLimitBand.Webhook)), "POST")));
        Assert.Equal(RateLimitBand.Priority, ApiRateLimit.Band(Request("a", With(new RateLimitBandAttribute(RateLimitBand.Priority)), "POST")));
        Assert.Equal(RateLimitBand.Polp, ApiRateLimit.Band(Request("a", With(new RateLimitBandAttribute(RateLimitBand.Polp)), "POST")));
    }

    [Fact]
    public void Relatorio_so_e_pesado_quando_decifra_o_historico()
    {
        var report = With(new EncryptedScanAttribute());
        Assert.Equal(RateLimitBand.Read, ApiRateLimit.Band(Request("a", report, query: "?sortBy=dueDate&year=2026")));
        Assert.Equal(RateLimitBand.Heavy, ApiRateLimit.Band(Request("a", report, query: "?sortBy=name")));
        Assert.Equal(RateLimitBand.Heavy, ApiRateLimit.Band(Request("a", report, query: "?sortBy=AMOUNT")));
        Assert.Equal(RateLimitBand.Heavy, ApiRateLimit.Band(Request("a", report, query: "?search=mercado")));
        Assert.Equal(RateLimitBand.Read, ApiRateLimit.Band(Request("a", Plain(), query: "?sortBy=name")));
    }

    [Fact]
    public void Janela_e_por_usuario_e_por_faixa()
    {
        var options = new ApiRateLimit.Options { Read = new() { PermitsPerWindow = 3, PerUserConcurrency = 8, PerUserQueue = 0 } };
        using var limiter = ApiRateLimit.WindowLimiter(options);

        for (var i = 0; i < 3; i++) Assert.True(limiter.AttemptAcquire(Request("a")).IsAcquired);
        Assert.False(limiter.AttemptAcquire(Request("a")).IsAcquired);
        Assert.True(limiter.AttemptAcquire(Request("b")).IsAcquired);
        Assert.True(limiter.AttemptAcquire(Request("a", method: "POST")).IsAcquired);
    }

    [Fact]
    public void Sem_sessao_a_origem_ipv6_conta_por_bloco_64_e_contas_no_mesmo_ip_ficam_separadas()
    {
        Assert.Equal(ApiRateLimit.Identity(Request(null, ip: "2001:db8:1:2::10")), ApiRateLimit.Identity(Request(null, ip: "2001:db8:1:2::99")));
        Assert.NotEqual(ApiRateLimit.Identity(Request(null, ip: "2001:db8:1:2::10")), ApiRateLimit.Identity(Request(null, ip: "2001:db8:1:3::10")));
        Assert.NotEqual(ApiRateLimit.Identity(Request("a")), ApiRateLimit.Identity(Request("b")));
    }

    [Fact]
    public void Concorrencia_por_usuario_nao_alcanca_outro_usuario()
    {
        var options = new ApiRateLimit.Options { Read = new() { PermitsPerWindow = 100, PerUserConcurrency = 2, PerUserQueue = 0 } };
        using var limiter = ApiRateLimit.UserConcurrencyLimiter(options);
        var held = new[] { limiter.AttemptAcquire(Request("a")), limiter.AttemptAcquire(Request("a")) };
        Assert.All(held, lease => Assert.True(lease.IsAcquired));
        Assert.False(limiter.AttemptAcquire(Request("a")).IsAcquired);
        Assert.True(limiter.AttemptAcquire(Request("b")).IsAcquired);
        held[0].Dispose();
        Assert.True(limiter.AttemptAcquire(Request("a")).IsAcquired);
    }

    [Fact]
    public void Fila_http_cheia_nao_bloqueia_revogacao_nem_webhook()
    {
        var options = new ApiRateLimit.Options
        {
            Http = new() { Concurrency = 1, Queue = 0 },
            PriorityLane = new() { Concurrency = 1, Queue = 0 },
            WebhookLane = new() { Concurrency = 1, Queue = 0 },
        };
        using var lanes = ApiRateLimit.LaneLimiter(options);
        Assert.True(lanes.AttemptAcquire(Request("a")).IsAcquired);
        Assert.False(lanes.AttemptAcquire(Request("b")).IsAcquired);
        Assert.True(lanes.AttemptAcquire(Request("b", With(new RateLimitBandAttribute(RateLimitBand.Priority)), "POST")).IsAcquired);
        Assert.True(lanes.AttemptAcquire(Request(null, With(new RateLimitBandAttribute(RateLimitBand.Webhook)), "POST")).IsAcquired);
        Assert.False(lanes.AttemptAcquire(Request(null, With(new RateLimitBandAttribute(RateLimitBand.Webhook)), "POST")).IsAcquired);
    }

    [Fact]
    public void Relatorio_pesado_tem_teto_global_proprio()
    {
        var options = new ApiRateLimit.Options { HeavyLane = new() { Concurrency = 1, Queue = 0 } };
        using var heavy = ApiRateLimit.HeavyLaneLimiter(options);
        var report = With(new EncryptedScanAttribute());
        Assert.True(heavy.AttemptAcquire(Request("a", report, query: "?sortBy=name")).IsAcquired);
        Assert.False(heavy.AttemptAcquire(Request("b", report, query: "?sortBy=name")).IsAcquired);
        Assert.True(heavy.AttemptAcquire(Request("b", report, query: "?sortBy=dueDate")).IsAcquired);
    }

    [Fact]
    public void Webhook_nao_tem_janela_mas_tem_teto_de_concorrencia()
    {
        var options = new ApiRateLimit.Options();
        using var window = ApiRateLimit.WindowLimiter(options);
        var webhook = With(new RateLimitBandAttribute(RateLimitBand.Webhook));
        for (var i = 0; i < 1000; i++) Assert.True(window.AttemptAcquire(Request(null, webhook, "POST")).IsAcquired);
        Assert.True(options.WebhookLane.Concurrency > 0);
    }

    [Fact]
    public void Recusa_e_classificada_pela_fila_que_encheu()
    {
        RateLimiterStatistics Stats(long available, long queued) => new() { CurrentAvailablePermits = available, CurrentQueuedCount = queued };
        Assert.Equal(ApiRateLimit.Rejection.Capacity, ApiRateLimit.Classify(Stats(1, 0), Stats(0, 3), null, 2, 3, 4));
        Assert.Equal(ApiRateLimit.Rejection.Capacity, ApiRateLimit.Classify(Stats(1, 0), Stats(5, 0), Stats(0, 4), 2, 3, 4));
        Assert.Equal(ApiRateLimit.Rejection.UserConcurrency, ApiRateLimit.Classify(Stats(0, 2), Stats(5, 0), null, 2, 3, 4));
        Assert.Equal(ApiRateLimit.Rejection.Window, ApiRateLimit.Classify(Stats(3, 0), Stats(10, 0), null, 2, 3, 4));
    }

    [Fact]
    public void Configuracao_sobrescreve_os_valores_provisorios()
    {
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["RateLimiting:Api:Read:PermitsPerWindow"] = "50",
            ["RateLimiting:Api:Http:Concurrency"] = "20",
        }).Build();
        var options = ApiRateLimit.Load(config);
        Assert.Equal(50, options.Read.PermitsPerWindow);
        Assert.Equal(8, options.Read.PerUserConcurrency);
        Assert.Equal(20, options.Http.Concurrency);
        Assert.Equal(512, options.Http.Queue);
    }
}
