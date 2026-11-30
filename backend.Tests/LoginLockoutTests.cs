using System.Net;
using ControlFinance.API.DTOs;
using ControlFinance.API.Models;
using ControlFinance.API.Services;
using ControlFinance.API.Tests.Support;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;

namespace ControlFinance.API.Tests;

public class LoginLockoutTests
{
    private const string Password = "senha1234";
    private const string Email = "joana@teste.com";
    private const string Ip = "127.0.0.1";

    private sealed class OkHandler : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct) =>
            Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK));
    }

    private sealed class FakeTokens : ITokenService
    {
        public IssuedToken GenerateToken(User user) => new("jwt", "csrf", DateTime.UtcNow.AddHours(1));
    }

    private static async Task<AuthService> RegisteredService(TestDb t, RateLimitService rateLimit)
    {
        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { ["Resend:ApiKey"] = "teste" })
            .Build();
        var service = new AuthService(t.Db, new FakeTokens(), new EmailService(config, new HttpClient(new OkHandler())),
            rateLimit, t.Encryption, NullLogger<AuthService>.Instance);
        var registered = await service.RegisterAsync(new RegisterRequestDto
        {
            Name = "Joana",
            Email = Email,
            Document = "52998224725",
            Password = Password,
            AcceptedTermsVersion = LegalDocuments.TermsVersion,
            AcceptedPrivacyVersion = LegalDocuments.PrivacyVersion,
            ConfirmsAdult = true,
        }, Ip);
        Assert.True(registered.Success);
        return service;
    }

    private static Task<(bool Success, string Error, AuthResult? Data, TimeSpan? LockedFor)> Login(
        AuthService service, string identifier, string password) =>
        service.LoginAsync(new LoginRequestDto { Identifier = identifier, Password = password }, Ip);

    [Fact]
    public async Task Cadastro_concluido_continua_contando_na_origem()
    {
        using var t = new TestDb();
        using var rateLimit = new RateLimitService();
        await RegisteredService(t, rateLimit);

        var source = t.Db.PolpApiCooldowns.Single(c => c.ClientKey.StartsWith("auth-ip:"));
        Assert.Equal(1, source.Attempts);
        Assert.DoesNotContain(t.Db.PolpApiCooldowns, c => c.ClientKey.StartsWith("auth-id:") && c.Attempts > 0);
    }

    [Fact]
    public async Task Senha_errada_antes_do_limite_nao_informa_bloqueio()
    {
        using var t = new TestDb();
        using var rateLimit = new RateLimitService();
        var service = await RegisteredService(t, rateLimit);

        for (var i = 0; i < 4; i++)
        {
            var result = await Login(service, Email, "errada");
            Assert.False(result.Success);
            Assert.Null(result.LockedFor);
            Assert.Equal("Credenciais inválidas.", result.Error);
        }
    }

    [Fact]
    public async Task Quinta_falha_bloqueia_e_informa_o_tempo_restante()
    {
        using var t = new TestDb();
        using var rateLimit = new RateLimitService();
        var service = await RegisteredService(t, rateLimit);

        for (var i = 0; i < 4; i++) await Login(service, Email, "errada");
        var result = await Login(service, Email, "errada");

        Assert.False(result.Success);
        Assert.NotNull(result.LockedFor);
        Assert.InRange(result.LockedFor!.Value, TimeSpan.FromMinutes(14), TimeSpan.FromMinutes(15));
        Assert.Equal("Muitas tentativas de login. Aguarde 15 minutos antes de tentar novamente.", result.Error);
    }

    [Fact]
    public async Task Senha_certa_durante_o_bloqueio_continua_recusada_como_bloqueio()
    {
        using var t = new TestDb();
        using var rateLimit = new RateLimitService();
        var service = await RegisteredService(t, rateLimit);

        for (var i = 0; i < 5; i++) await Login(service, Email, "errada");
        var result = await Login(service, Email, Password);

        Assert.False(result.Success);
        Assert.Null(result.Data);
        Assert.NotNull(result.LockedFor);
    }

    [Fact]
    public async Task Identificador_sem_conta_bloqueia_igual_e_nao_revela_cadastro()
    {
        using var t = new TestDb();
        using var rateLimit = new RateLimitService();
        var service = await RegisteredService(t, rateLimit);

        (bool Success, string Error, AuthResult? Data, TimeSpan? LockedFor) existing = default, missing = default;
        for (var i = 0; i < 5; i++)
        {
            existing = await Login(service, Email, "errada");
            missing = await Login(service, "ninguem@teste.com", "errada");
        }

        Assert.Equal(existing.Error, missing.Error);
        Assert.NotNull(missing.LockedFor);
    }

    private static Task<(bool Success, string Error, AuthResult? Data, TimeSpan? LockedFor)> LoginFrom(
        AuthService service, string identifier, string password, string ip) =>
        service.LoginAsync(new LoginRequestDto { Identifier = identifier, Password = password }, ip);

    [Fact]
    public async Task Falhas_vindas_de_outra_rede_nao_bloqueiam_o_dono()
    {
        using var t = new TestDb();
        using var rateLimit = new RateLimitService();
        var service = await RegisteredService(t, rateLimit);

        for (var i = 0; i < 5; i++) await LoginFrom(service, Email, "errada", "198.51.100.7");
        Assert.NotNull((await LoginFrom(service, Email, "errada", "198.51.100.7")).LockedFor);

        var owner = await LoginFrom(service, Email, Password, "203.0.113.20");
        Assert.True(owner.Success);
    }

    [Fact]
    public async Task Mesma_conta_escrita_de_outro_jeito_e_ipv6_do_mesmo_bloco_somam_no_mesmo_par()
    {
        using var t = new TestDb();
        using var rateLimit = new RateLimitService();
        var service = await RegisteredService(t, rateLimit);

        await LoginFrom(service, "JOANA@teste.com", "errada", "2001:db8:5:6::1");
        await LoginFrom(service, " joana@TESTE.com ", "errada", "2001:db8:5:6::2");
        for (var i = 0; i < 3; i++) await LoginFrom(service, Email, "errada", "2001:db8:5:6::" + (10 + i));
        Assert.NotNull((await LoginFrom(service, Email, Password, "2001:db8:5:6::99")).LockedFor);

        Assert.Equal(RateLimitService.LoginIdentity("529.982.247-25"), RateLimitService.LoginIdentity("52998224725"));
    }

    [Fact]
    public async Task Ataque_distribuido_acima_de_20_tentativas_passa_a_uma_tentativa_a_cada_30_segundos_sem_bloquear_15_minutos()
    {
        using var t = new TestDb();
        using var rateLimit = new RateLimitService();
        var service = await RegisteredService(t, rateLimit);

        for (var i = 0; i < RateLimitService.SlowdownAfterIdentifierAttempts; i++)
            Assert.Null((await LoginFrom(service, Email, "errada", $"198.51.100.{i + 1}")).LockedFor);

        var allowed = await LoginFrom(service, Email, "errada", "198.51.100.101");
        Assert.False(allowed.Success);
        Assert.Null(allowed.LockedFor);

        var throttled = await LoginFrom(service, Email, Password, "198.51.100.102");
        Assert.False(throttled.Success);
        Assert.NotNull(throttled.LockedFor);
        Assert.InRange(throttled.LockedFor!.Value, TimeSpan.FromSeconds(1), RateLimitService.SlowdownSpacing);

        var other = await LoginFrom(service, "outra@teste.com", "errada", "198.51.100.103");
        Assert.Null(other.LockedFor);
    }

    [Fact]
    public async Task Dono_tentando_de_novo_durante_a_espera_do_ataque_distribuido_nao_e_bloqueado_por_15_minutos()
    {
        using var t = new TestDb();
        using var rateLimit = new RateLimitService();
        var service = await RegisteredService(t, rateLimit);

        for (var i = 0; i <= RateLimitService.SlowdownAfterIdentifierAttempts; i++)
            await LoginFrom(service, Email, "errada", $"198.51.100.{i + 1}");

        for (var i = 0; i < 10; i++)
        {
            var retry = await LoginFrom(service, Email, Password, "203.0.113.30");
            Assert.NotNull(retry.LockedFor);
            Assert.True(retry.LockedFor!.Value <= RateLimitService.SlowdownSpacing);
        }
    }

    [Fact]
    public async Task Cpf_com_letra_ou_arroba_nao_chega_a_conta_nem_contorna_o_limite()
    {
        using var t = new TestDb();
        using var rateLimit = new RateLimitService();
        var service = await RegisteredService(t, rateLimit);

        foreach (var variant in new[] { "52998224725a", "a52998224725", "52998224725@x.y", "cpf 52998224725" })
            Assert.False((await Login(service, variant, Password)).Success);

        for (var i = 0; i < 5; i++) await Login(service, "529.982.247-25", "errada");
        Assert.NotNull((await Login(service, "52998224725", Password)).LockedFor);
    }

    [Fact]
    public async Task Email_com_os_digitos_de_um_cpf_nao_e_achado_pelo_login_por_cpf()
    {
        using var t = new TestDb();
        using var rateLimit = new RateLimitService();
        var service = await RegisteredService(t, rateLimit);
        var other = await service.RegisterAsync(new RegisterRequestDto
        {
            Name = "Outra",
            Email = "52998224725@teste.com",
            Document = "11144477735",
            Password = "outra1234",
            AcceptedTermsVersion = LegalDocuments.TermsVersion,
            AcceptedPrivacyVersion = LegalDocuments.PrivacyVersion,
            ConfirmsAdult = true,
        }, Ip);
        Assert.True(other.Success);

        var byDocument = await Login(service, "52998224725", Password);
        Assert.True(byDocument.Success);
        Assert.Equal(Email, byDocument.Data!.User.Email);

        Assert.False((await Login(service, "52998224725@teste.com", Password)).Success);
        Assert.True((await Login(service, "52998224725@teste.com", "outra1234")).Success);
    }
}
