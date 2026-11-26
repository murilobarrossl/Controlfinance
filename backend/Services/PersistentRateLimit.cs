using System.Security.Cryptography;
using System.Text;
using ControlFinance.API.Data;
using ControlFinance.API.Models;
using Microsoft.EntityFrameworkCore;

namespace ControlFinance.API.Services;

// Chaves só com prefixo + hash: a tabela não pode guardar id de usuário ou de consentimento em claro.
public static class PersistentRateLimit
{
    private const int HashChars = 40;

    public static string Key(string prefix, Guid id) =>
        prefix + Convert.ToHexString(SHA256.HashData(id.ToByteArray()))[..HashChars];

    public static string Key(string prefix, string value) =>
        prefix + Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(value)))[..HashChars];

    public static async Task<TimeSpan?> TryAcquireAsync(AppDbContext db, string key, TimeSpan spacing, int burst, DateTime now, CancellationToken ct)
    {
        var tolerance = spacing * (Math.Max(1, burst) - 1);
        if (await ReserveAsync(db, key, spacing, tolerance, now, ct)) return null;
        var tat = await db.PolpApiCooldowns.AsNoTracking().Where(x => x.ClientKey == key)
            .Select(x => (DateTime?)x.RetryAt).SingleOrDefaultAsync(ct);
        var wait = (tat ?? now) - tolerance - now;
        return wait > TimeSpan.Zero ? wait : TimeSpan.FromMilliseconds(50);
    }

    public static async Task<TimeSpan?> TryAcquireAllAsync(AppDbContext db, IReadOnlyList<(string Key, TimeSpan Spacing, int Burst)> limits, DateTime now, CancellationToken ct)
    {
        for (var i = 0; i < limits.Count; i++)
        {
            var (key, spacing, burst) = limits[i];
            if (await TryAcquireAsync(db, key, spacing, burst, now, ct) is not { } wait) continue;
            for (var j = 0; j < i; j++) await RefundAsync(db, limits[j].Key, limits[j].Spacing, now, ct);
            return wait;
        }
        return null;
    }

    public static async Task<DateTime?> TryLeaseAsync(AppDbContext db, string key, TimeSpan duration, DateTime now, CancellationToken ct)
    {
        var until = now + duration;
        if (db.Database.IsNpgsql())
            return await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO "PolpApiCooldowns" ("ClientKey", "RetryAt") VALUES ({key}, {until})
                ON CONFLICT ("ClientKey") DO UPDATE SET "RetryAt" = EXCLUDED."RetryAt"
                WHERE "PolpApiCooldowns"."RetryAt" <= {now}
                """, ct) > 0 ? until : null;
        return await UpsertAsync(db, key, current => current is null || current <= now ? until : null, ct) ? until : null;
    }

    // Contador de janela fixa (autenticação): a janela começa na primeira tentativa e termina em RetryAt. Uma
    // instrução só por chamada, então tentativas simultâneas em instâncias diferentes nunca recebem o mesmo número.
    public static async Task<(int Attempts, DateTime WindowEnd)> CountAttemptAsync(AppDbContext db, string key, TimeSpan window,
        DateTime now, CancellationToken ct)
    {
        var end = now + window;
        if (db.Database.IsNpgsql())
        {
            var row = (await db.PolpApiCooldowns.FromSql($"""
                INSERT INTO "PolpApiCooldowns" ("ClientKey", "RetryAt", "Attempts") VALUES ({key}, {end}, 1)
                ON CONFLICT ("ClientKey") DO UPDATE SET
                    "Attempts" = CASE WHEN "PolpApiCooldowns"."RetryAt" > {now} THEN "PolpApiCooldowns"."Attempts" + 1 ELSE 1 END,
                    "RetryAt" = CASE WHEN "PolpApiCooldowns"."RetryAt" > {now} THEN "PolpApiCooldowns"."RetryAt" ELSE {end} END
                RETURNING *
                """).AsNoTracking().ToListAsync(ct)).Single();
            return (row.Attempts, row.RetryAt);
        }

        var current = await db.PolpApiCooldowns.SingleOrDefaultAsync(x => x.ClientKey == key, ct);
        if (current is null) db.PolpApiCooldowns.Add(current = new PolpApiCooldown { ClientKey = key, RetryAt = end, Attempts = 1 });
        else if (current.RetryAt > now) current.Attempts++;
        else (current.RetryAt, current.Attempts) = (end, 1);
        await db.SaveChangesAsync(ct);
        db.Entry(current).State = EntityState.Detached;
        return (current.Attempts, current.RetryAt);
    }

    public static async Task<(int Attempts, DateTime WindowEnd)?> ReadAttemptsAsync(AppDbContext db, string key, DateTime now, CancellationToken ct)
    {
        var row = await db.PolpApiCooldowns.AsNoTracking().FirstOrDefaultAsync(x => x.ClientKey == key && x.RetryAt > now, ct);
        return row is null ? null : (row.Attempts, row.RetryAt);
    }

    // Só a própria tentativa, e só na mesma janela: quem acerta a senha não apaga as falhas de outros.
    public static Task RefundAttemptAsync(AppDbContext db, string key, DateTime windowEnd, CancellationToken ct) =>
        db.PolpApiCooldowns.Where(x => x.ClientKey == key && x.RetryAt == windowEnd && x.Attempts > 0)
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.Attempts, x => x.Attempts - 1), ct);

    public static Task ResetAttemptsAsync(AppDbContext db, string key, CancellationToken ct) =>
        db.PolpApiCooldowns.Where(x => x.ClientKey == key).ExecuteDeleteAsync(ct);

    public static Task<int> DeleteExpiredAsync(AppDbContext db, string prefix, DateTime now, CancellationToken ct) =>
        db.PolpApiCooldowns.Where(x => x.ClientKey.StartsWith(prefix) && x.RetryAt <= now).ExecuteDeleteAsync(ct);

    public static Task ReleaseLeaseAsync(AppDbContext db, string key, DateTime owned, CancellationToken ct) =>
        db.PolpApiCooldowns.Where(x => x.ClientKey == key && x.RetryAt == owned).ExecuteDeleteAsync(ct);

    private static async Task<bool> ReserveAsync(AppDbContext db, string key, TimeSpan spacing, TimeSpan tolerance, DateTime now, CancellationToken ct)
    {
        if (db.Database.IsNpgsql())
            return await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO "PolpApiCooldowns" ("ClientKey", "RetryAt") VALUES ({key}, {now + spacing})
                ON CONFLICT ("ClientKey") DO UPDATE SET "RetryAt" = GREATEST("PolpApiCooldowns"."RetryAt", {now}) + {spacing}
                WHERE "PolpApiCooldowns"."RetryAt" <= {now + tolerance}
                """, ct) > 0;
        return await UpsertAsync(db, key,
            current => current is null ? now + spacing
                : current <= now + tolerance ? (current > now ? current.Value : now) + spacing
                : null, ct);
    }

    private static async Task RefundAsync(AppDbContext db, string key, TimeSpan spacing, DateTime now, CancellationToken ct)
    {
        if (db.Database.IsNpgsql())
        {
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                UPDATE "PolpApiCooldowns" SET "RetryAt" = GREATEST("RetryAt" - {spacing}, {now})
                WHERE "ClientKey" = {key} AND "RetryAt" > {now}
                """, ct);
            return;
        }
        await UpsertAsync(db, key, current => current > now ? (current.Value - spacing > now ? current.Value - spacing : now) : null, ct);
    }

    private static async Task<bool> UpsertAsync(AppDbContext db, string key, Func<DateTime?, DateTime?> next, CancellationToken ct)
    {
        var row = await db.PolpApiCooldowns.SingleOrDefaultAsync(x => x.ClientKey == key, ct);
        if (next(row?.RetryAt) is not { } value) return false;
        if (row is null) db.PolpApiCooldowns.Add(new PolpApiCooldown { ClientKey = key, RetryAt = value });
        else row.RetryAt = value;
        await db.SaveChangesAsync(ct);
        db.Entry(db.PolpApiCooldowns.Local.Single(x => x.ClientKey == key)).State = EntityState.Detached;
        return true;
    }
}
