using System.Buffers.Binary;
using System.Security.Cryptography;
using System.Text;
using ControlFinance.API.Data;
using ControlFinance.API.Models;
using Microsoft.EntityFrameworkCore;

namespace ControlFinance.API.Services;

public enum EmailVerificationSend
{
    Sent,
    AlreadyVerified,
    TooSoon,
    Unavailable
}

// Validade e limites de reenvio aprovados pelo dono em 2026-11-24.
public static class EmailVerification
{
    public static readonly TimeSpan Validity = TimeSpan.FromHours(24);
    public static readonly TimeSpan ResendSpacing = TimeSpan.FromMinutes(1);
    public const int SendsPerDay = 5;
    private const int MacBytes = 32;
    private const int PayloadBytes = 16 + 8;

    public static bool IsRequired(IConfiguration? config) => config?.GetValue("Auth:RequireEmailVerification", true) ?? true;

    // O e-mail entra no MAC: trocar o e-mail invalida qualquer link já enviado.
    public static string CreateToken(IConfiguration config, Guid userId, string email, DateTime expiresAt)
    {
        var buffer = new byte[PayloadBytes + MacBytes];
        userId.TryWriteBytes(buffer.AsSpan(0, 16));
        BinaryPrimitives.WriteInt64BigEndian(buffer.AsSpan(16, 8), new DateTimeOffset(expiresAt).ToUnixTimeSeconds());
        Mac(config, buffer.AsSpan(0, PayloadBytes), email).CopyTo(buffer.AsSpan(PayloadBytes));
        return Base64UrlEncode(buffer);
    }

    public static bool TryReadToken(string? token, out Guid userId, out DateTime expiresAt, out byte[] payload, out byte[] mac)
    {
        userId = Guid.Empty;
        expiresAt = default;
        payload = [];
        mac = [];
        if (string.IsNullOrWhiteSpace(token) || token.Length > 128 || Base64UrlDecode(token) is not { Length: PayloadBytes + MacBytes } raw)
            return false;
        payload = raw[..PayloadBytes];
        mac = raw[PayloadBytes..];
        userId = new Guid(raw.AsSpan(0, 16));
        expiresAt = DateTimeOffset.FromUnixTimeSeconds(BinaryPrimitives.ReadInt64BigEndian(raw.AsSpan(16, 8))).UtcDateTime;
        return true;
    }

    public static bool MacMatches(IConfiguration config, byte[] payload, byte[] mac, string email) =>
        CryptographicOperations.FixedTimeEquals(Mac(config, payload, email), mac);

    // welcome: o e-mail do cadastro, boas-vindas com o link, consome os mesmos limites de reenvio.
    public static async Task<(EmailVerificationSend Result, TimeSpan? RetryAfter)> SendAsync(
        AppDbContext db, IServiceProvider services, IConfiguration config, User user, DateTime now, CancellationToken ct,
        bool welcome = false)
    {
        if (user.EmailVerifiedAt is not null) return (EmailVerificationSend.AlreadyVerified, null);
        if (!ConfigSecrets.IsConfigured(config["Resend:ApiKey"])) return (EmailVerificationSend.Unavailable, null);
        var email = services.GetRequiredService<EmailService>();
        if (LinkBase(config) is not { } linkBase)
        {
            if (welcome) await email.SendWelcomeEmailAsync(user.Email, null);
            return (EmailVerificationSend.Unavailable, null);
        }

        var wait = await PersistentRateLimit.TryAcquireAllAsync(db,
        [
            (PersistentRateLimit.Key("email-verify-day:", user.Id), TimeSpan.FromDays(1) / SendsPerDay, SendsPerDay),
            (PersistentRateLimit.Key("email-verify-min:", user.Id), ResendSpacing, 1),
        ], now, ct);
        if (wait is not null) return (EmailVerificationSend.TooSoon, wait);

        var link = $"{linkBase}/verificar-email#token={CreateToken(config, user.Id, user.Email, now + Validity)}";
        if (welcome) await email.SendWelcomeEmailAsync(user.Email, link);
        else await email.SendEmailVerificationAsync(user.Email, link);
        return (EmailVerificationSend.Sent, null);
    }

    private static string? LinkBase(IConfiguration config)
    {
        var configured = config["App:FrontendUrl"];
        if (string.IsNullOrWhiteSpace(configured))
            configured = config.GetSection("Cors:AllowedOrigins").Get<string[]>()?.FirstOrDefault();
        return Uri.TryCreate(configured, UriKind.Absolute, out var uri) && (uri.Scheme == Uri.UriSchemeHttps || uri.IsLoopback)
            ? uri.GetLeftPart(UriPartial.Authority)
            : null;
    }

    private static byte[] Mac(IConfiguration config, ReadOnlySpan<byte> payload, string email)
    {
        var secret = config["JwtSettings:SecretKey"] ?? throw new InvalidOperationException("JwtSettings:SecretKey não configurado.");
        var key = HKDF.DeriveKey(HashAlgorithmName.SHA256, Encoding.UTF8.GetBytes(secret), 32,
            info: Encoding.UTF8.GetBytes("cf-email-verification-v1"));
        var normalized = Encoding.UTF8.GetBytes(email.Trim().ToLowerInvariant());
        var data = new byte[payload.Length + normalized.Length];
        payload.CopyTo(data);
        normalized.CopyTo(data, payload.Length);
        return HMACSHA256.HashData(key, data);
    }

    private static string Base64UrlEncode(byte[] bytes) =>
        Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    private static byte[]? Base64UrlDecode(string value)
    {
        var padded = value.Replace('-', '+').Replace('_', '/');
        padded += (padded.Length % 4) switch { 2 => "==", 3 => "=", _ => "" };
        try { return Convert.FromBase64String(padded); }
        catch (FormatException) { return null; }
    }
}
