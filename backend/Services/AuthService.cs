using ControlFinance.API.Data;
using ControlFinance.API.DTOs;
using ControlFinance.API.Models;
using Microsoft.EntityFrameworkCore;

namespace ControlFinance.API.Services;

public record AuthResult(User User, IssuedToken Token);

public enum RegisterError { None, Invalid, AlreadyRegistered }

public interface IAuthService
{
    Task<(bool Success, string Error, RegisterError Code, AuthResult? Data)> RegisterAsync(RegisterRequestDto dto, string ipAddress);
    Task<(bool Success, string Error, AuthResult? Data, TimeSpan? LockedFor)> LoginAsync(LoginRequestDto dto, string ipAddress);
}

public class AuthService : IAuthService
{
    // Usado para rodar o BCrypt mesmo quando o usuário não existe: sem isso, a resposta
    // volta mais rápido para identificadores inexistentes (não roda o Verify), o que vaza
    // pelo tempo de resposta se aquele e-mail/CPF tem conta ou não.
    private static readonly string DummyPasswordHash = BCrypt.Net.BCrypt.HashPassword(Guid.NewGuid().ToString());

    private readonly AppDbContext _db;
    private readonly ITokenService _tokenService;
    private readonly RateLimitService _rateLimit;
    private readonly IEncryptionService _encryption;
    private readonly ILogger<AuthService> _logger;

    public AuthService(AppDbContext db, ITokenService tokenService,
        EmailService emailService, RateLimitService rateLimit, IEncryptionService encryption,
        ILogger<AuthService> logger)
    {
        _db = db;
        _tokenService = tokenService;
        _rateLimit = rateLimit;
        _encryption = encryption;
        _logger = logger;
    }

    public async Task<(bool Success, string Error, RegisterError Code, AuthResult? Data)> RegisterAsync(RegisterRequestDto dto, string ipAddress)
    {
        // O cadastro só vale contra o texto vigente: assim o registro de aceite aponta pra versão
        // que a pessoa realmente viu na tela.
        if (dto.AcceptedTermsVersion != LegalDocuments.TermsVersion || dto.AcceptedPrivacyVersion != LegalDocuments.PrivacyVersion)
            return (false, "Os Termos de Uso ou a Política de Privacidade foram atualizados. Recarregue a página e confirme novamente.", RegisterError.Invalid, null);

        if (!dto.ConfirmsAdult)
            return (false, "O Control Finance é destinado a maiores de 18 anos.", RegisterError.Invalid, null);

        var normalizedEmail = dto.Email.Trim().ToLower();

        // Mesmo limiter do login, com chaves próprias: evita criação em massa de contas
        // sem travar tentativas de login legítimas.
        // Mensagem genérica de propósito, igual ao login: não avisa que o limite foi batido.
        var registerIdentifier = $"register:{normalizedEmail}";
        var attempt = await _rateLimit.BeginAsync(_db, registerIdentifier, ipAddress, "register");
        if (attempt.LockedFor is not null)
            return (false, "Não foi possível concluir o cadastro. Tente novamente mais tarde.", RegisterError.Invalid, null);

        // Cada tentativa já foi contada em BeginAsync; só o cadastro concluído devolve a vaga.
        var emailExists = await _db.Users.AnyAsync(u => u.Email == normalizedEmail);
        if (emailExists)
            return (false, "E-mail já cadastrado.", RegisterError.AlreadyRegistered, null);

        var cleanDocument = CleanDocument(dto.Document);

        // Dígito verificador (mod 11): rejeita documento estruturalmente inválido (sequência
        // repetida, dígito verificador que não bate) antes de gastar uma consulta ao banco.
        // Não confirma que o CPF/CNPJ existe de fato na Receita Federal: isso exigiria um
        // serviço externo pago, fora do escopo aqui.
        if (!DocumentValidator.IsValid(cleanDocument))
            return (false, "CPF/CNPJ inválido.", RegisterError.Invalid, null);

        // Unicidade conferida contra todas as versões da chave de busca: um CPF cadastrado com a
        // chave antiga também precisa bloquear um novo cadastro do mesmo CPF.
        var documentHash = _encryption.ComputeLookupHash(cleanDocument);
        var documentHashCandidates = _encryption.ComputeLookupHashCandidates(cleanDocument);
        var docExists = await _db.Users.AnyAsync(u => documentHashCandidates.Contains(u.DocumentHash));
        if (docExists)
            return (false, "CPF/CNPJ já cadastrado.", RegisterError.AlreadyRegistered, null);

        // Do documento, só ficam o hash (login por CPF/CNPJ, unicidade, conferência na conexão
        // bancária) e o tipo. O número em si não é gravado em lugar nenhum.
        var user = new User
        {
            Name = dto.Name.Trim(),
            Email = normalizedEmail,
            DocumentHash = documentHash,
            DocumentType = DocumentTypes.FromDigits(cleanDocument),
            PasswordHash = BCrypt.Net.BCrypt.HashPassword(dto.Password),
            TimeZone = UserClock.Normalize(dto.TimeZone),
        };

        _db.Users.Add(user);
        _db.ConsentRecords.AddRange(
            new ConsentRecord { UserId = user.Id, Kind = ConsentKinds.Terms, Version = LegalDocuments.TermsVersion },
            new ConsentRecord { UserId = user.Id, Kind = ConsentKinds.Privacy, Version = LegalDocuments.PrivacyVersion },
            new ConsentRecord { UserId = user.Id, Kind = ConsentKinds.AdultDeclaration, Version = LegalDocuments.TermsVersion });
        await _db.SaveChangesAsync();

        await _rateLimit.RegistrationSucceededAsync(_db, attempt);
        var token = _tokenService.GenerateToken(user);

        return (true, string.Empty, RegisterError.None, new AuthResult(user, token));
    }

    public async Task<(bool Success, string Error, AuthResult? Data, TimeSpan? LockedFor)> LoginAsync(LoginRequestDto dto, string ipAddress)
    {
        var login = RateLimitService.ParseLoginIdentifier(dto.Identifier);
        const string genericError = "Credenciais inválidas.";

        // Rate limiting por identificador E por IP: só por identificador permitiria testar
        // senha em várias contas diferentes do mesmo IP sem nunca travar. Bloqueado, nem roda o
        // BCrypt: a senha certa também é recusada até a janela passar.
        var attempt = await _rateLimit.BeginLoginAsync(_db, login, ipAddress);
        var blocked = attempt.LockedFor is not null;

        // E-mail só pelo e-mail e documento só pelo hash: um e-mail cadastrado com os dígitos do CPF de outra
        // pessoa não pode ser achado pelo login por CPF, e vice-versa.
        var identifierHashCandidates = login.Kind == RateLimitService.LoginIdentifierKind.Document
            ? _encryption.ComputeLookupHashCandidates(login.Value)
            : Array.Empty<string>();
        var user = login.Kind switch
        {
            RateLimitService.LoginIdentifierKind.Email => await _db.Users.FirstOrDefaultAsync(u => u.Email == login.Value),
            RateLimitService.LoginIdentifierKind.Document => await _db.Users.FirstOrDefaultAsync(u => identifierHashCandidates.Contains(u.DocumentHash)),
            _ => null,
        };

        // Roda o BCrypt mesmo quando o usuário não existe (contra o hash dummy), e usa a
        // mesma mensagem de erro em todos os casos: senão dá pra descobrir se um e-mail/CPF
        // tem conta pelo tempo ou pelo texto da resposta.
        var passwordValid = !blocked && BCrypt.Net.BCrypt.Verify(dto.Password, user?.PasswordHash ?? DummyPasswordHash);

        if (blocked || user is null || !user.IsActive || !passwordValid)
        {
            var lockedFor = await _rateLimit.LockoutAfterFailureAsync(_db, attempt);
            return (false, lockedFor is null ? genericError : LockoutMessage(lockedFor.Value), null, lockedFor);
        }

        await _rateLimit.SucceededAsync(_db, attempt);

        // Login por CPF/CNPJ é um dos dois momentos em que o documento passa pela aplicação:
        // aproveita pra regravar o hash com a chave de busca ativa (rotação gradual, já que o
        // documento não é guardado e não dá pra recalcular em lote).
        if (login.Kind == RateLimitService.LoginIdentifierKind.Document && !_encryption.IsActiveLookupHash(user.DocumentHash))
            user.DocumentHash = _encryption.ComputeLookupHash(login.Value);

        // Login sem fuso (Swagger, cliente de API) ou com fuso inválido não derruba o que já
        // estava gravado para o padrão.
        if (UserClock.IsValid(dto.TimeZone) && dto.TimeZone != user.TimeZone)
            user.TimeZone = dto.TimeZone!;

        if (_db.ChangeTracker.HasChanges())
            await _db.SaveChangesAsync();
        // Antes do token: sem atividade gravada, o login não é concluído.
        await UserActivity.RecordWithRetryAsync(_db, user.Id, DateTime.UtcNow, CancellationToken.None);

        var token = _tokenService.GenerateToken(user);
        return (true, string.Empty, new AuthResult(user, token), null);
    }

    private static string LockoutMessage(TimeSpan remaining)
    {
        var minutes = Math.Max(1, (int)Math.Ceiling(remaining.TotalMinutes));
        return $"Muitas tentativas de login. Aguarde {minutes} {(minutes == 1 ? "minuto" : "minutos")} antes de tentar novamente.";
    }

    private static string CleanDocument(string doc) =>
        new string(doc.Where(char.IsDigit).ToArray());

    public static UserInfoDto ToUserInfo(User user) => new()
    {
        Id = user.Id,
        Name = user.Name,
        Email = user.Email,
        DocumentType = user.DocumentType,
        DueRemindersEnabled = user.DueRemindersEnabled,
        MonthlySummaryEnabled = user.MonthlySummaryEnabled,
    };
}
