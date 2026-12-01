using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using ControlFinance.API.Data;
using ControlFinance.API.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ControlFinance.API.Controllers;

// Stream SSE que só diz "os dados deste usuário mudaram" (um contador), nunca o que mudou: a tela refaz as mesmas
// leituras autenticadas de sempre. O usuário vem só do token; não há parâmetro que escolha outra conta.
[ApiController]
[Route("api/data-changes")]
[Authorize]
public class DataChangesController(
    AppDbContext db, DataChangeHub hub, SessionValidator sessions, ITokenRevocationService revocation, IConfiguration config)
    : ApiControllerBase
{
    private static readonly TimeSpan Heartbeat = TimeSpan.FromSeconds(25);

    [HttpGet("stream")]
    [RateLimitBand(RateLimitBand.Stream)]
    public async Task Stream(CancellationToken ct)
    {
        var userId = UserId;
        var jti = User.FindFirstValue(JwtRegisteredClaimNames.Jti);
        var hasVersion = int.TryParse(User.FindFirstValue(SessionClaims.TokenVersion), out var tokenVersion);

        // Tempo de vida limitado: a reconexão passa de novo pela validação completa da sessão, e uma sessão encerrada
        // nunca mantém um stream aberto além do token nem do prazo configurado.
        var now = DateTimeOffset.UtcNow;
        var closeAt = now + TimeSpan.FromMinutes(Math.Clamp(config.GetValue<int?>("DataChanges:StreamLifetimeMinutes") ?? 15, 1, 60));
        if (long.TryParse(User.FindFirstValue(JwtRegisteredClaimNames.Exp), out var exp)
            && DateTimeOffset.FromUnixTimeSeconds(exp) is var expiresAt && expiresAt < closeAt)
            closeAt = expiresAt;
        if (jti is null || !hasVersion || closeAt <= now)
        {
            Response.StatusCode = StatusCodes.Status401Unauthorized;
            return;
        }

        // Inscreve antes da primeira leitura: um commit entre a leitura e a inscrição não se perde.
        using var subscription = hub.Subscribe(userId);
        using var lifetime = CancellationTokenSource.CreateLinkedTokenSource(ct);
        lifetime.CancelAfter(closeAt - now);
        var token = lifetime.Token;

        HttpContext.Features.Get<IHttpResponseBodyFeature>()?.DisableBuffering();
        Response.ContentType = "text/event-stream";
        Response.Headers["X-Accel-Buffering"] = "no";

        try
        {
            var sent = await SendIfChangedAsync(userId, null, token);
            while (true)
            {
                using var beat = CancellationTokenSource.CreateLinkedTokenSource(token);
                beat.CancelAfter(Heartbeat);
                bool open;
                try
                {
                    open = await subscription.Reader.WaitToReadAsync(beat.Token);
                }
                catch (OperationCanceledException) when (!token.IsCancellationRequested)
                {
                    await Response.WriteAsync(": \n\n", token);
                    await Response.Body.FlushAsync(token);
                    continue;
                }
                if (!open) return;
                while (subscription.Reader.TryRead(out _)) { }

                if (await revocation.IsRevokedAsync(jti, false, token)
                    || !await sessions.IsValidAsync(userId, tokenVersion, false, token))
                    return;
                sent = await SendIfChangedAsync(userId, sent, token);
            }
        }
        catch (OperationCanceledException) when (token.IsCancellationRequested)
        {
        }
        catch (Exception ex) when (DatabaseFailure.IsTransient(ex) && Response.HasStarted)
        {
            // A aba reconecta e compara a versão: o que mudou nesse meio-tempo não se perde.
        }
    }

    private async Task<long?> SendIfChangedAsync(Guid userId, long? sent, CancellationToken ct)
    {
        var version = await db.UserDataVersions.AsNoTracking()
            .Where(v => v.UserId == userId)
            .Select(v => (long?)v.Version)
            .FirstOrDefaultAsync(ct) ?? 0;
        if (version == sent) return sent;
        await Response.WriteAsync($"event: version\ndata: {version}\n\n", ct);
        await Response.Body.FlushAsync(ct);
        return version;
    }
}
