using ControlFinance.API.Services;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Npgsql;

namespace ControlFinance.API.Tests;

public class StartupDatabaseConnectionTests
{
    private static IConfiguration Config(string connection, int? timeout = null) =>
        new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["ConnectionStrings:DefaultConnection"] = connection,
            ["Database:ConnectionTimeoutSeconds"] = timeout?.ToString()
        }).Build();

    [Fact]
    public void Timeout_padrao_preserva_SSL_e_pool()
    {
        var result = new NpgsqlConnectionStringBuilder(StartupDatabaseConnection.Configure(
            Config("Host=example.invalid;SSL Mode=VerifyFull;Maximum Pool Size=8")));
        Assert.Equal(30, result.Timeout);
        Assert.Equal(SslMode.VerifyFull, result.SslMode);
        Assert.Equal(8, result.MaxPoolSize);
    }

    [Fact]
    public void Configuracao_nao_substitui_destino_remoto_por_localhost()
    {
        var original = new NpgsqlConnectionStringBuilder
        {
            Host = "database.example.invalid", Port = 6543, Database = "development_remote",
            Username = "test_user", Password = "test-only", SslMode = SslMode.VerifyFull
        };
        var result = new NpgsqlConnectionStringBuilder(StartupDatabaseConnection.Configure(Config(original.ConnectionString)));
        Assert.Equal(original.Host, result.Host);
        Assert.Equal(original.Port, result.Port);
        Assert.Equal(original.Database, result.Database);
        Assert.Equal(original.Username, result.Username);
        Assert.Equal(original.Password, result.Password);
        Assert.Equal(original.SslMode, result.SslMode);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(12)]
    public void Timeout_explicito_nao_e_sobrescrito(int timeout)
    {
        var result = new NpgsqlConnectionStringBuilder(StartupDatabaseConnection.Configure(Config($"Host=example.invalid;Timeout={timeout}")));
        Assert.Equal(timeout, result.Timeout);
    }

    [Theory]
    [InlineData("Host=example.invalid", GssEncryptionMode.Disable)]
    [InlineData("Host=example.invalid;GSS Encryption Mode=Prefer", GssEncryptionMode.Prefer)]
    public void Gss_desligado_por_padrao_e_valor_explicito_preservado(string connection, GssEncryptionMode expected)
    {
        var result = new NpgsqlConnectionStringBuilder(StartupDatabaseConnection.Configure(Config(connection)));
        Assert.Equal(expected, result.GssEncryptionMode);
    }

    [Fact]
    public void Configuracao_permite_ajustar_timeout()
    {
        var result = new NpgsqlConnectionStringBuilder(StartupDatabaseConnection.Configure(Config("Host=example.invalid;Timeout=12", 45)));
        Assert.Equal(45, result.Timeout);
    }

    [Fact]
    public async Task Timeout_transitorio_repete_apenas_ate_a_conexao_abrir()
    {
        var calls = 0;
        var delays = new List<TimeSpan>();
        await StartupDatabaseConnection.OpenAsync(_ => ++calls < 3
            ? Task.FromException(new NpgsqlException("simulado", new TimeoutException())) : Task.CompletedTask,
            NullLogger.Instance, default, (duration, _) => { delays.Add(duration); return Task.CompletedTask; });
        Assert.Equal(3, calls);
        Assert.Equal(new[] { TimeSpan.FromSeconds(1), TimeSpan.FromSeconds(2) }, delays);
    }

    [Fact]
    public async Task Falha_persistente_tem_limite_e_nao_expoe_mensagem_do_provedor()
    {
        var calls = 0;
        var error = await Assert.ThrowsAsync<InvalidOperationException>(() => StartupDatabaseConnection.OpenAsync(_ =>
        {
            calls++;
            return Task.FromException(new NpgsqlException("informacao-privada-simulada", new TimeoutException()));
        }, NullLogger.Instance, default, (_, _) => Task.CompletedTask));
        Assert.Equal(3, calls);
        Assert.DoesNotContain("informacao-privada", error.ToString());
        Assert.Contains("Nenhuma migration", error.Message);
        Assert.Contains("NpgsqlException -> TimeoutException", error.Message);
    }

    [Fact]
    public async Task Credencial_invalida_nao_e_repetida()
    {
        var calls = 0;
        await Assert.ThrowsAsync<PostgresException>(() => StartupDatabaseConnection.OpenAsync(_ =>
        {
            calls++;
            return Task.FromException(new PostgresException("autenticacao recusada", "FATAL", "FATAL", "28P01"));
        }, NullLogger.Instance, default));
        Assert.Equal(1, calls);
    }

    [Fact]
    public async Task Falha_transitoria_encapsulada_pelo_EF_e_repetida()
    {
        var calls = 0;
        await StartupDatabaseConnection.OpenAsync(_ => ++calls == 1
            ? Task.FromException(new InvalidOperationException("EF", new NpgsqlException("simulado", new System.Net.Sockets.SocketException((int)System.Net.Sockets.SocketError.ConnectionRefused))))
            : Task.CompletedTask, NullLogger.Instance, default, (_, _) => Task.CompletedTask);
        Assert.Equal(2, calls);
    }

    [Fact]
    public async Task Falha_encapsulada_persistente_nao_expoe_dados_do_provedor()
    {
        var calls = 0;
        var error = await Assert.ThrowsAsync<InvalidOperationException>(() => StartupDatabaseConnection.OpenAsync(_ =>
        {
            calls++;
            return Task.FromException(new InvalidOperationException("EF", new NpgsqlException("informacao-privada-simulada", new TimeoutException())));
        }, NullLogger.Instance, default, (_, _) => Task.CompletedTask));
        Assert.Equal(3, calls);
        Assert.DoesNotContain("informacao-privada", error.ToString());
        Assert.Contains("InvalidOperationException -> NpgsqlException -> TimeoutException", error.Message);
    }

    [Fact]
    public async Task Erro_de_programacao_ou_autenticacao_encapsulado_nao_e_repetido()
    {
        foreach (var failure in new[] {
            new InvalidOperationException("erro de programacao"),
            new InvalidOperationException("EF", new PostgresException("recusada", "FATAL", "FATAL", "28P01")) })
        {
            var calls = 0;
            var error = await Assert.ThrowsAsync<InvalidOperationException>(() => StartupDatabaseConnection.OpenAsync(_ =>
            {
                calls++;
                return Task.FromException(failure);
            }, NullLogger.Instance, default));
            Assert.Same(failure, error);
            Assert.Equal(1, calls);
        }
    }

    [Fact]
    public async Task Cancelamento_interrompe_as_tentativas()
    {
        using var cancellation = new CancellationTokenSource();
        var calls = 0;
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => StartupDatabaseConnection.OpenAsync(_ =>
        {
            calls++;
            return Task.FromException(new TimeoutException());
        }, NullLogger.Instance, cancellation.Token, (_, _) => { cancellation.Cancel(); return Task.CompletedTask; }));
        Assert.Equal(1, calls);
    }
}
