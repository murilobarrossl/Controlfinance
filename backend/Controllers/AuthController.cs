using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using ControlFinance.API.Data;
using ControlFinance.API.DTOs;
using ControlFinance.API.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ControlFinance.API.Controllers;

[ApiController]
[Route("api/auth")]
public class AuthController : ApiControllerBase
{
    private readonly IAuthService _authService;
    private readonly ITokenRevocationService _tokenRevocation;
    private readonly SessionValidator _sessionValidator;
    private readonly AppDbContext _db;
    private readonly IConfiguration _config;
    private readonly AccessLogService _accessLog;

    public AuthController(IAuthService authService, ITokenRevocationService tokenRevocation,
        SessionValidator sessionValidator, AppDbContext db, IConfiguration config, AccessLogService accessLog)
    {
        _accessLog = accessLog;
        _authService = authService;
        _tokenRevocation = tokenRevocation;
        _sessionValidator = sessionValidator;
        _db = db;
        _config = config;
    }

    /// <summary>
    /// Cadastra um novo usuário e abre a sessão (cookie httpOnly).
    /// </summary>
    /// POST /api/auth/register
    [HttpPost("register")]
    [ProducesResponseType(typeof(AuthResponseDto), StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Register([FromBody] RegisterRequestDto dto)
    {
        var ipAddress = HttpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown";
        var (success, error, code, data) = await _authService.RegisterAsync(dto, ipAddress);

        if (!success)
        {
            var statusCode = code == RegisterError.AlreadyRegistered
                ? StatusCodes.Status409Conflict
                : StatusCodes.Status400BadRequest;

            return StatusCode(statusCode, new { message = error });
        }

        await _accessLog.RecordAsync(data!.User.Id, "register", ipAddress);
        var session = await StartSessionAsync(data!);
        await TrySendWelcomeAsync(data!.User);
        return StatusCode(StatusCodes.Status201Created, session);
    }

    /// <summary>
    /// Autentica o usuário com e-mail ou CPF/CNPJ + senha e abre a sessão (cookie httpOnly).
    /// </summary>
    /// POST /api/auth/login
    [HttpPost("login")]
    [ProducesResponseType(typeof(AuthResponseDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status429TooManyRequests)]
    public async Task<IActionResult> Login([FromBody] LoginRequestDto dto)
    {
        var ipAddress = HttpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown";
        var (success, error, data, lockedFor) = await _authService.LoginAsync(dto, ipAddress);

        if (lockedFor is { } remaining)
        {
            var seconds = Math.Max(1, (int)Math.Ceiling(remaining.TotalSeconds));
            Response.Headers.RetryAfter = seconds.ToString(System.Globalization.CultureInfo.InvariantCulture);
            return StatusCode(StatusCodes.Status429TooManyRequests, new { message = error, retryAfterSeconds = seconds });
        }

        if (!success)
            return Unauthorized(new { message = error });

        await _accessLog.RecordAsync(data!.User.Id, "login", ipAddress);
        await RequestPendingConsentChecksAsync(data!.User.Id);
        return Ok(await StartSessionAsync(data!));
    }

    /// <summary>
    /// Dados do usuário da sessão atual + o segredo anti-CSRF dela. É como o frontend descobre,
    /// ao abrir/recarregar a página, se já existe uma sessão válida (o cookie não é legível por JS).
    /// </summary>
    /// GET /api/auth/me
    [Authorize]
    [HttpGet("me")]
    [ProducesResponseType(typeof(AuthResponseDto), StatusCodes.Status200OK)]
    public async Task<IActionResult> Me(CancellationToken ct)
    {
        var user = await _db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == UserId, ct);
        if (user is null) return NotFound();

        var info = AuthService.ToUserInfo(user);
        info.PendingPrivacyVersion = await PendingPrivacyVersionAsync(user.Id);
        await RequestPendingConsentChecksAsync(user.Id);
        return Ok(new AuthResponseDto
        {
            User = info,
            CsrfToken = User.FindFirstValue(SessionClaims.Csrf) ?? string.Empty,
        });
    }

    [Authorize]
    [HttpPost("email-verification")]
    public async Task<IActionResult> SendEmailVerification(CancellationToken ct)
    {
        var user = await _db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == UserId, ct);
        if (user is null) return NotFound();

        EmailVerificationSend result;
        TimeSpan? retryAfter;
        try
        {
            (result, retryAfter) = await EmailVerification.SendAsync(_db, HttpContext.RequestServices, _config, user, DateTime.UtcNow, ct);
        }
        catch (HttpRequestException)
        {
            return StatusCode(StatusCodes.Status502BadGateway, new { message = "Não foi possível enviar o e-mail agora. Tente novamente mais tarde." });
        }

        switch (result)
        {
            case EmailVerificationSend.AlreadyVerified:
                return Ok(new { emailVerified = true, sent = false });
            case EmailVerificationSend.Sent:
                return Ok(new { emailVerified = false, sent = true });
            case EmailVerificationSend.TooSoon:
                var seconds = Math.Max(1, (int)Math.Ceiling(retryAfter!.Value.TotalSeconds));
                Response.Headers.RetryAfter = seconds.ToString(System.Globalization.CultureInfo.InvariantCulture);
                return StatusCode(StatusCodes.Status429TooManyRequests, new
                {
                    message = "Um e-mail de confirmação foi enviado há pouco. Tente novamente mais tarde.",
                    retryAfterSeconds = seconds
                });
            default:
                return StatusCode(StatusCodes.Status503ServiceUnavailable, new { message = "O envio de e-mail está indisponível no momento." });
        }
    }

    [AllowAnonymous]
    [HttpPost("email-verification/confirm")]
    public async Task<IActionResult> ConfirmEmailVerification([FromBody] EmailVerificationConfirmDto dto, CancellationToken ct)
    {
        const string invalid = "Link de confirmação inválido ou expirado.";
        if (!EmailVerification.TryReadToken(dto.Token, out var userId, out var expiresAt, out var payload, out var mac)
            || expiresAt < DateTime.UtcNow)
            return BadRequest(new { message = invalid });

        var user = await _db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == userId && u.IsActive, ct);
        if (user is null || !EmailVerification.MacMatches(_config, payload, mac, user.Email))
            return BadRequest(new { message = invalid });

        if (user.EmailVerifiedAt is null)
            await _db.Users.Where(u => u.Id == userId && u.EmailVerifiedAt == null && u.Email == user.Email)
                .ExecuteUpdateAsync(u => u.SetProperty(x => x.EmailVerifiedAt, DateTime.UtcNow), ct);
        return Ok(new { emailVerified = true });
    }

    /// <summary>
    /// Encerra a sessão atual: revoga o token (por JTI) e apaga o cookie. Revogar é o que torna o
    /// logout real, já que o JWT continuaria válido até expirar.
    /// </summary>
    /// POST /api/auth/logout
    [Authorize]
    [HttpPost("logout")]
    public async Task<IActionResult> Logout()
    {
        var jti = User.FindFirstValue(JwtRegisteredClaimNames.Jti);
        var expClaim = User.FindFirstValue(JwtRegisteredClaimNames.Exp);

        if (!string.IsNullOrEmpty(jti) && long.TryParse(expClaim, out var expUnix))
        {
            var expiresAt = DateTimeOffset.FromUnixTimeSeconds(expUnix).UtcDateTime;
            await _tokenRevocation.RevokeAsync(jti, expiresAt);
        }

        SessionCookie.Delete(HttpContext, _config);
        return NoContent();
    }

    /// <summary>
    /// Encerra todas as sessões do usuário, em qualquer aparelho: incrementa a versão de sessão,
    /// e todo token emitido antes passa a ser recusado (ver SessionValidator).
    /// </summary>
    /// POST /api/auth/logout-all
    [Authorize]
    [HttpPost("logout-all")]
    public async Task<IActionResult> LogoutAll(CancellationToken ct)
    {
        await _db.Users
            .Where(u => u.Id == UserId)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.TokenVersion, u => u.TokenVersion + 1), ct);

        _sessionValidator.Invalidate(UserId);
        SessionCookie.Delete(HttpContext, _config);
        return NoContent();
    }

    private async Task<AuthResponseDto> StartSessionAsync(AuthResult result)
    {
        SessionCookie.Append(HttpContext, _config, result.Token.Jwt, result.Token.ExpiresAt);
        var info = AuthService.ToUserInfo(result.User);
        info.PendingPrivacyVersion = await PendingPrivacyVersionAsync(result.User.Id);
        return new AuthResponseDto
        {
            User = info,
            CsrfToken = result.Token.CsrfToken,
        };
    }

    // Um único e-mail no cadastro (boas-vindas com o link de confirmação), que nunca impede o cadastro: o
    // usuário pede outro envio na tela de conexão bancária. Só o id vai pro log, nunca o e-mail.
    private async Task TrySendWelcomeAsync(Models.User user)
    {
        try
        {
            await EmailVerification.SendAsync(_db, HttpContext.RequestServices, _config, user, DateTime.UtcNow, HttpContext.RequestAborted, welcome: true);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            HttpContext.RequestServices.GetService<ILogger<AuthController>>()?
                .LogWarning("Falha ao enviar o e-mail de boas-vindas para o usuário {UserId} ({ErrorType})", user.Id, ex.GetType().Name);
        }
    }

    private async Task RequestPendingConsentChecksAsync(Guid userId)
    {
        if (!ConfigSecrets.IsPolpEnabled(_config) || HttpContext.RequestServices.GetService<IEncryptionService>() is not { } encryption) return;
        try
        {
            await PolpConsentStatusRequests.RequestPendingForUserAsync(_db, userId,
                PolpConsentStatusRequests.SourceKey(HttpContext.Connection.RemoteIpAddress, encryption),
                PolpConsentStatusRequests.Capacity(_config), DateTime.UtcNow, HttpContext.RequestAborted,
                HttpContext.RequestServices.GetService<ILogger<AuthController>>());
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            HttpContext.RequestServices.GetService<ILogger<AuthController>>()?
                .LogWarning("Falha ao pedir a verificação de autorizações pendentes ({ErrorType})", ex.GetType().Name);
        }
    }

    // Aviso pendente até existir ciência (privacy_notice) ou o registro do cadastro da versão vigente.
    private async Task<string?> PendingPrivacyVersionAsync(Guid userId) =>
        await LegalDocuments.HasCurrentPrivacyRecordAsync(_db, userId, LegalDocuments.PrivacyVersion, HttpContext.RequestAborted)
            ? null
            : LegalDocuments.PrivacyVersion;
}
