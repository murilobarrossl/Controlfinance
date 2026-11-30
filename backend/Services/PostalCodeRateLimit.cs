using ControlFinance.API.Data;

namespace ControlFinance.API.Services;

// Limite da consulta de CEP (30 a cada 10 min, aprovado pelo proprietário em 27/11/2026) no mesmo contador persistente da
// autenticação: vale para todas as instâncias, e cada chamada é uma instrução atômica, então requisições simultâneas
// nunca recebem o mesmo número. Chave = HMAC do usuário logado ou da origem de rede (NetworkSource): nem o IP nem o
// id do usuário são gravados.
public sealed class PostalCodeRateLimit(IEncryptionService encryption)
{
    public const int MaxLookups = 30;
    public static readonly TimeSpan Window = TimeSpan.FromMinutes(10);

    private const string KeyPrefix = "cep-";
    private static readonly TimeSpan SweepEvery = TimeSpan.FromMinutes(1);
    private static long _lastSweepTicks;

    public async Task<TimeSpan?> CountAsync(AppDbContext db, Guid? userId, string? ipAddress, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        await SweepAsync(db, now, ct);
        var subject = userId is { } id ? $"user:{id}" : $"ip:{NetworkSource.Normalize(ipAddress)}";
        var key = PersistentRateLimit.Key(KeyPrefix, encryption.ComputeLookupHash("postal-code-rate-limit:" + subject));
        var (lookups, windowEnd) = await PersistentRateLimit.CountAttemptAsync(db, key, Window, now, ct);
        return lookups > MaxLookups ? windowEnd - now : null;
    }

    private static async Task SweepAsync(AppDbContext db, DateTime now, CancellationToken ct)
    {
        var last = Interlocked.Read(ref _lastSweepTicks);
        if (now.Ticks - last < SweepEvery.Ticks || Interlocked.CompareExchange(ref _lastSweepTicks, now.Ticks, last) != last) return;
        await PersistentRateLimit.DeleteExpiredAsync(db, KeyPrefix, now, ct);
    }
}
