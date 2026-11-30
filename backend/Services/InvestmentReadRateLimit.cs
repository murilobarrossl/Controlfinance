using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Security.Claims;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;

namespace ControlFinance.API.Services;

// Leituras da aba Investimentos (lista, detalhe, histórico, planejamento): janela própria de 120 leituras/min por
// usuário, folgada para o uso real (releitura automática de 60 s e vários detalhes abertos) e fatal para scripts.
// Concorrência por usuário e teto global vêm de ApiRateLimit, como no resto da API.
public static class InvestmentReadRateLimit
{
    public const string Policy = "investments-read";
    public const int PermitsPerWindow = 120;
    public static readonly TimeSpan Window = TimeSpan.FromMinutes(1);

    public static string PartitionKey(HttpContext context)
    {
        var user = context.User.FindFirstValue(JwtRegisteredClaimNames.Sub) ?? context.User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (user is not null) return $"user:{user}";
        return context.Connection.RemoteIpAddress is IPAddress address ? $"ip:{NetworkSource.Normalize(address)}" : "ip:unknown";
    }

    public static RateLimitPartition<string> Partition(HttpContext context) =>
        RateLimitPartition.GetSlidingWindowLimiter(PartitionKey(context), _ => new SlidingWindowRateLimiterOptions
        {
            PermitLimit = PermitsPerWindow,
            Window = Window,
            SegmentsPerWindow = 6,
            QueueLimit = 0,
        });

    public static bool AppliesTo(HttpContext context) =>
        context.GetEndpoint()?.Metadata.GetMetadata<EnableRateLimitingAttribute>()?.PolicyName == Policy;

    public static IServiceCollection AddInvestmentReadRateLimit(this IServiceCollection services) =>
        services.AddRateLimiter(options => options.AddPolicy(Policy, Partition));
}
