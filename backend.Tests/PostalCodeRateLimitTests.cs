using ControlFinance.API.Services;
using ControlFinance.API.Tests.Support;
using Microsoft.EntityFrameworkCore;

namespace ControlFinance.API.Tests;

public class PostalCodeRateLimitTests
{
    private static async Task<TimeSpan?> Exhaust(PostalCodeRateLimit limit, TestDb t, Guid? user, string ip)
    {
        for (var i = 0; i < PostalCodeRateLimit.MaxLookups; i++)
            Assert.Null(await limit.CountAsync(t.Db, user, ip, CancellationToken.None));
        return await limit.CountAsync(t.Db, user, ip, CancellationToken.None);
    }

    [Fact]
    public async Task Bloqueia_a_31a_consulta_da_mesma_origem_e_nao_grava_o_ip()
    {
        using var t = new TestDb();
        var limit = new PostalCodeRateLimit(t.Encryption);

        Assert.NotNull(await Exhaust(limit, t, null, "203.0.113.7"));
        Assert.Null(await limit.CountAsync(t.Db, null, "203.0.113.8", CancellationToken.None));
        Assert.DoesNotContain(await t.Db.PolpApiCooldowns.Select(x => x.ClientKey).ToListAsync(), k => k.Contains("203.0.113"));
    }

    [Fact]
    public async Task Ipv6_conta_por_bloco_64()
    {
        using var t = new TestDb();
        var limit = new PostalCodeRateLimit(t.Encryption);

        for (var i = 0; i < PostalCodeRateLimit.MaxLookups; i++)
            Assert.Null(await limit.CountAsync(t.Db, null, $"2001:db8:1:2::{i + 1:x}", CancellationToken.None));
        Assert.NotNull(await limit.CountAsync(t.Db, null, "2001:db8:1:2:ffff::1", CancellationToken.None));
        Assert.Null(await limit.CountAsync(t.Db, null, "2001:db8:1:3::1", CancellationToken.None));
    }

    [Fact]
    public async Task Usuario_logado_tem_contador_proprio_independente_do_ip()
    {
        using var t = new TestDb();
        var limit = new PostalCodeRateLimit(t.Encryption);

        Assert.NotNull(await Exhaust(limit, t, t.User.Id, "203.0.113.7"));
        Assert.Null(await limit.CountAsync(t.Db, null, "203.0.113.7", CancellationToken.None));
        Assert.NotNull(await limit.CountAsync(t.Db, t.User.Id, "198.51.100.1", CancellationToken.None));
    }
}
