using System.Security.Cryptography;
using System.Text;
using ControlFinance.API.Data;

namespace ControlFinance.API.Services;

// Bloqueia tanto por identificador (email/CPF, ou a conta na exclusão) quanto por IP, com propósitos diferentes:
// - Por identificador: trava força bruta vertical (uma conta, muitas senhas).
// - Por IP: trava um script martelando várias contas de uma máquina/rede só.
// O limite de IP é propositalmente generoso (bem mais alto que o de identificador) para não travar rede
// compartilhada legítima (escritório, universidade, CGNAT de operadora).
//
// Contadores no banco (PersistentRateLimit, tabela PolpApiCooldowns), valendo para todas as instâncias e
// reinícios. Janela fixa de 15 min a partir da primeira tentativa: uma janela que se renovasse a cada falha
// deixaria uma rede compartilhada acumular erros de digitação esparsos até travar todo mundo.
// Cada tentativa reserva a sua vaga antes da conferência da senha (BeginAsync): requisições simultâneas não
// passam juntas pelo limite. Um sucesso devolve só a própria vaga do IP; zerar o contador do IP deixaria quem
// tem uma conta válida apagar as falhas de um ataque. As chaves são HMAC com a chave de busca do servidor:
// nem o IP nem o e-mail/CPF são gravados.
public sealed class RateLimitService(IEncryptionService? encryption = null) : IDisposable
{
    public const int MaxAttemptsPerIdentifier = 5;
    public const int MaxAttemptsPerIp = 100;
    public static readonly TimeSpan Window = TimeSpan.FromMinutes(15);
    // Login (aprovado pelo dono em 2026-11-29): o bloqueio por conta vale por par conta + origem, para quem erra
    // de outra rede não trancar o dono; somando todas as origens, a conta passa a aceitar uma tentativa por vez.
    public const int SlowdownAfterIdentifierAttempts = 20;
    public static readonly TimeSpan SlowdownSpacing = TimeSpan.FromSeconds(30);

    private const string KeyPrefix = "auth-";
    private const string IdentifierPrefix = KeyPrefix + "id:";
    private const string SourcePrefix = KeyPrefix + "ip:";
    private const string PairPrefix = KeyPrefix + "pair:";
    private const string SlowdownPrefix = KeyPrefix + "slow:";
    private static readonly TimeSpan SweepEvery = TimeSpan.FromMinutes(1);
    private static long _lastSweepTicks;

    // Sem IEncryptionService (testes): HMAC com chave aleatória do processo, como era antes.
    private readonly byte[] _fallbackSecret = RandomNumberGenerator.GetBytes(32);

    public sealed record Attempt(string IdentifierKey, string SourceKey, DateTime SourceWindowEnd, TimeSpan? LockedFor,
        string? AccountKey = null, DateTime AccountWindowEnd = default);

    private string Key(string prefix, string value)
    {
        var keyed = encryption?.ComputeLookupHash("auth-rate-limit:" + value)
            ?? Convert.ToBase64String(HMACSHA256.HashData(_fallbackSecret, Encoding.UTF8.GetBytes(value)));
        return PersistentRateLimit.Key(prefix, keyed);
    }

    // Conta esta tentativa nos dois contadores. LockedFor preenchido = acima do limite: não confira a senha.
    // Falha do banco propaga: sem o controle, a tentativa não acontece.
    // scope separa os contadores de origem de cada operação (login, cadastro, exclusão), como antes.
    public async Task<Attempt> BeginAsync(AppDbContext db, string identifier, string? ipAddress, string scope, CancellationToken ct = default)
    {
        var now = DateTime.UtcNow;
        await SweepAsync(db, now, ct);
        var identifierKey = Key(IdentifierPrefix, identifier);
        var sourceKey = Key(SourcePrefix, $"{scope}:{NetworkSource.Normalize(ipAddress)}");
        var (identifierAttempts, identifierEnd) = await PersistentRateLimit.CountAttemptAsync(db, identifierKey, Window, now, ct);
        var (sourceAttempts, sourceEnd) = await PersistentRateLimit.CountAttemptAsync(db, sourceKey, Window, now, ct);
        var locked = Longest(
            identifierAttempts > MaxAttemptsPerIdentifier ? identifierEnd - now : null,
            sourceAttempts > MaxAttemptsPerIp ? sourceEnd - now : null);
        return new Attempt(identifierKey, sourceKey, sourceEnd, locked);
    }

    // Depois de uma falha: a tentativa que atinge o limite já informa o bloqueio. Tentativas restantes nunca são
    // expostas; o bloqueio pode ser, porque o contador cresce com qualquer identificador, exista conta ou não.
    // Login: 5 por conta + origem (IPv6 por /64) e 100 por origem a cada 15 min, como bloqueio; acima de 20 tentativas
    // da conta somando todas as origens na janela, uma tentativa a cada 30 s (GCRA compartilhado), sem bloquear o dono.
    // Trocar de IP não zera nada: o contador da conta é o mesmo para todas as origens. Nenhum IP é guardado; as
    // chaves continuam HMAC e vencem com a janela.
    public async Task<Attempt> BeginLoginAsync(AppDbContext db, LoginIdentifier login, string? ipAddress, CancellationToken ct = default)
    {
        var now = DateTime.UtcNow;
        await SweepAsync(db, now, ct);
        var identifier = login.Value;
        var source = NetworkSource.Normalize(ipAddress);
        var pairKey = Key(PairPrefix, $"{identifier}\n{source}");
        var sourceKey = Key(SourcePrefix, $"login:{source}");
        var accountKey = Key(IdentifierPrefix, identifier);
        var (pairAttempts, pairEnd) = await PersistentRateLimit.CountAttemptAsync(db, pairKey, Window, now, ct);
        var (sourceAttempts, sourceEnd) = await PersistentRateLimit.CountAttemptAsync(db, sourceKey, Window, now, ct);
        var (accountAttempts, accountEnd) = await PersistentRateLimit.CountAttemptAsync(db, accountKey, Window, now, ct);
        var locked = Longest(
            pairAttempts > MaxAttemptsPerIdentifier ? pairEnd - now : null,
            sourceAttempts > MaxAttemptsPerIp ? sourceEnd - now : null);
        if (locked is null && accountAttempts > SlowdownAfterIdentifierAttempts)
        {
            locked = await PersistentRateLimit.TryAcquireAsync(db, Key(SlowdownPrefix, identifier), SlowdownSpacing, 1, now, ct);
            // Tentativa barrada pelo ritmo não conferiu senha: não conta como falha do par nem da conta. Senão o dono,
            // tentando de novo durante a espera, acumularia 5 no próprio par e ficaria bloqueado por 15 min por causa
            // de um ataque de outras redes.
            if (locked is not null)
            {
                await PersistentRateLimit.RefundAttemptAsync(db, pairKey, pairEnd, ct);
                await PersistentRateLimit.RefundAttemptAsync(db, accountKey, accountEnd, ct);
            }
        }
        return new Attempt(pairKey, sourceKey, sourceEnd, locked, accountKey, accountEnd);
    }

    public enum LoginIdentifierKind { Email, Document, Unrecognized }

    public readonly record struct LoginIdentifier(LoginIdentifierKind Kind, string Value);

    // A busca da conta (AuthService.LoginAsync) usa este mesmo valor: se a busca aceitasse algo que o contador não
    // normaliza (ex.: CPF com uma letra no fim), cada variante teria contador próprio e chegaria à mesma conta.
    public static LoginIdentifier ParseLoginIdentifier(string identifier)
    {
        var value = identifier.Trim().ToLowerInvariant();
        if (value.Contains('@')) return new(LoginIdentifierKind.Email, value);
        var digits = new string(value.Where(char.IsAsciiDigit).ToArray());
        return digits.Length > 0 && value.All(c => char.IsAsciiDigit(c) || c is '.' or '-' or '/' or ' ')
            ? new(LoginIdentifierKind.Document, digits)
            : new(LoginIdentifierKind.Unrecognized, value);
    }

    public static string LoginIdentity(string identifier) => ParseLoginIdentifier(identifier).Value;

    public async Task<TimeSpan?> LockoutAfterFailureAsync(AppDbContext db, Attempt attempt, CancellationToken ct = default)
    {
        if (attempt.LockedFor is { } locked) return locked;
        var now = DateTime.UtcNow;
        var identifier = await PersistentRateLimit.ReadAttemptsAsync(db, attempt.IdentifierKey, now, ct);
        var source = await PersistentRateLimit.ReadAttemptsAsync(db, attempt.SourceKey, now, ct);
        return Longest(
            identifier is { } i && i.Attempts >= MaxAttemptsPerIdentifier ? i.WindowEnd - now : null,
            source is { } s && s.Attempts >= MaxAttemptsPerIp ? s.WindowEnd - now : null);
    }

    // Cadastro concluído não devolve a vaga da origem (aprovado pelo dono em 2026-11-29): contas criadas em série a
    // partir de uma mesma rede contam no mesmo teto das tentativas, sem afetar o login de quem já tem conta.
    public Task RegistrationSucceededAsync(AppDbContext db, Attempt attempt, CancellationToken ct = default) =>
        PersistentRateLimit.ResetAttemptsAsync(db, attempt.IdentifierKey, ct);

    public async Task SucceededAsync(AppDbContext db, Attempt attempt, CancellationToken ct = default)
    {
        await PersistentRateLimit.ResetAttemptsAsync(db, attempt.IdentifierKey, ct);
        await PersistentRateLimit.RefundAttemptAsync(db, attempt.SourceKey, attempt.SourceWindowEnd, ct);
        // O acerto devolve só a própria vaga do contador da conta: zerar apagaria as falhas de um ataque em curso.
        if (attempt.AccountKey is { } account)
            await PersistentRateLimit.RefundAttemptAsync(db, account, attempt.AccountWindowEnd, ct);
    }

    // Contador vencido não serve para nada: sai em até um minuto com tráfego de login, e a limpeza diária da inbox
    // (PolpInboxCleanupService) remove o que sobrar.
    private static async Task SweepAsync(AppDbContext db, DateTime now, CancellationToken ct)
    {
        var last = Interlocked.Read(ref _lastSweepTicks);
        if (now.Ticks - last < SweepEvery.Ticks || Interlocked.CompareExchange(ref _lastSweepTicks, now.Ticks, last) != last) return;
        await PersistentRateLimit.DeleteExpiredAsync(db, KeyPrefix, now, ct);
    }

    private static TimeSpan? Longest(TimeSpan? a, TimeSpan? b) =>
        a is null ? b : b is null ? a : a > b ? a : b;

    public void Dispose() { }
}
