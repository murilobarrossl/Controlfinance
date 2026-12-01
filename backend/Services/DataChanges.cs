using System.Data.Common;
using System.Runtime.CompilerServices;
using System.Threading.Channels;
using ControlFinance.API.Data;
using ControlFinance.API.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Npgsql;

namespace ControlFinance.API.Services;

public static class DataChanges
{
    public const string NotifyChannel = "cf_data_changes";

    private static readonly ConditionalWeakTable<DbContext, HashSet<Guid>> Pending = new();

    // Deve rodar dentro da transação que grava os dados: a versão nova e o NOTIFY só passam a existir no commit,
    // então nenhuma aba é avisada de algo que um rollback desfez. O aviso leva só o id do usuário e nunca sai do banco.
    public static async Task SignalAsync(AppDbContext db, Guid userId, CancellationToken ct)
    {
        if (db.Database.IsNpgsql())
        {
            await db.Database.ExecuteSqlAsync($"""
                INSERT INTO "UserDataVersions" ("UserId", "Version")
                SELECT {userId}, 1 WHERE EXISTS (SELECT 1 FROM "Users" WHERE "Id" = {userId})
                ON CONFLICT ("UserId") DO UPDATE SET "Version" = "UserDataVersions"."Version" + 1
                """, ct);
            await db.Database.ExecuteSqlAsync($"SELECT pg_notify({NotifyChannel}, {userId.ToString("N")})", ct);
        }
        else if (await db.Users.AnyAsync(u => u.Id == userId, ct))
        {
            var updated = await db.UserDataVersions.Where(v => v.UserId == userId)
                .ExecuteUpdateAsync(s => s.SetProperty(v => v.Version, v => v.Version + 1), ct);
            if (updated == 0)
            {
                db.UserDataVersions.Add(new UserDataVersion { UserId = userId, Version = 1 });
                await db.SaveChangesAsync(ct);
            }
        }

        if (db.Database.CurrentTransaction is not null)
            lock (Pending) Pending.GetOrCreateValue(db).Add(userId);
    }

    internal static Guid[] Take(DbContext? db)
    {
        if (db is null) return [];
        lock (Pending)
        {
            if (!Pending.TryGetValue(db, out var users)) return [];
            Pending.Remove(db);
            return [.. users];
        }
    }
}

public sealed class DataChangeHub
{
    private readonly Dictionary<Guid, HashSet<Channel<bool>>> _subscribers = [];

    public Subscription Subscribe(Guid userId)
    {
        var channel = Channel.CreateBounded<bool>(new BoundedChannelOptions(1) { FullMode = BoundedChannelFullMode.DropWrite });
        lock (_subscribers)
        {
            if (!_subscribers.TryGetValue(userId, out var set)) _subscribers[userId] = set = [];
            set.Add(channel);
        }
        return new Subscription(this, userId, channel);
    }

    public void Publish(Guid userId)
    {
        Channel<bool>[] targets;
        lock (_subscribers)
        {
            if (!_subscribers.TryGetValue(userId, out var set)) return;
            targets = [.. set];
        }
        foreach (var channel in targets) channel.Writer.TryWrite(true);
    }

    public void PublishAll()
    {
        Channel<bool>[] targets;
        lock (_subscribers) targets = [.. _subscribers.Values.SelectMany(s => s)];
        foreach (var channel in targets) channel.Writer.TryWrite(true);
    }

    private void Remove(Guid userId, Channel<bool> channel)
    {
        lock (_subscribers)
        {
            if (!_subscribers.TryGetValue(userId, out var set)) return;
            set.Remove(channel);
            if (set.Count == 0) _subscribers.Remove(userId);
        }
    }

    public sealed class Subscription(DataChangeHub hub, Guid userId, Channel<bool> channel) : IDisposable
    {
        public ChannelReader<bool> Reader => channel.Reader;
        public void Dispose() => hub.Remove(userId, channel);
    }
}

// Entrega na própria instância depois do commit: cobre o caso sem conexão de LISTEN. Com o LISTEN ativo o mesmo
// aviso chega duas vezes aqui, e o stream só escreve quando a versão lida no banco mudou.
public sealed class DataChangeInterceptor(DataChangeHub hub) : DbTransactionInterceptor
{
    public override void TransactionCommitted(DbTransaction transaction, TransactionEndEventData eventData)
    {
        foreach (var userId in DataChanges.Take(eventData.Context)) hub.Publish(userId);
    }

    public override Task TransactionCommittedAsync(DbTransaction transaction, TransactionEndEventData eventData, CancellationToken cancellationToken = default)
    {
        TransactionCommitted(transaction, eventData);
        return Task.CompletedTask;
    }

    public override void TransactionRolledBack(DbTransaction transaction, TransactionEndEventData eventData) =>
        DataChanges.Take(eventData.Context);

    public override Task TransactionRolledBackAsync(DbTransaction transaction, TransactionEndEventData eventData, CancellationToken cancellationToken = default)
    {
        DataChanges.Take(eventData.Context);
        return Task.CompletedTask;
    }
}

// Uma conexão de sessão por instância, só para LISTEN (aprovado pelo proprietário em 30/11/2026). O pooler em modo
// transação descarta o LISTEN, por isso a conexão é própria (ConnectionStrings:Notifications) e não a do pool.
public sealed class DataChangeListener(DataChangeHub hub, IConfiguration config, IHostEnvironment environment,
    ILogger<DataChangeListener> logger) : BackgroundService
{
    private static readonly TimeSpan MaxBackoff = TimeSpan.FromMinutes(1);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var configured = config.GetConnectionString("Notifications");
        if (string.IsNullOrWhiteSpace(configured))
        {
            if (environment.IsDevelopment())
                logger.LogInformation("ConnectionStrings:Notifications ausente: avisos de dados novos só alcançam abas conectadas a esta instância.");
            else
                logger.LogWarning("ConnectionStrings:Notifications ausente: avisos de dados novos só alcançam abas conectadas a esta instância.");
            return;
        }

        var connectionString = Prepare(configured);
        var backoff = TimeSpan.FromSeconds(1);
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await using var connection = new NpgsqlConnection(connectionString);
                connection.Notification += (_, e) =>
                {
                    if (Guid.TryParseExact(e.Payload, "N", out var userId)) hub.Publish(userId);
                };
                await connection.OpenAsync(stoppingToken);
                await using (var listen = new NpgsqlCommand($"LISTEN {DataChanges.NotifyChannel}", connection))
                    await listen.ExecuteNonQueryAsync(stoppingToken);
                // Avisos de commits feitos enquanto não havia LISTEN se perderam: cada stream relê sua versão.
                hub.PublishAll();
                backoff = TimeSpan.FromSeconds(1);
                while (true) await connection.WaitAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception ex)
            {
                logger.LogWarning("Conexão de avisos de dados novos caiu ({ErrorType}); reconectando.", ex.GetType().Name);
            }

            try { await Task.Delay(backoff, stoppingToken); }
            catch (OperationCanceledException) { return; }
            backoff = TimeSpan.FromTicks(Math.Min(backoff.Ticks * 2, MaxBackoff.Ticks));
        }
    }

    // Keepalive faz o WaitAsync falhar numa conexão morta em vez de esperar para sempre sem avisos.
    private static string Prepare(string connectionString)
    {
        var builder = new NpgsqlConnectionStringBuilder(connectionString) { Pooling = false };
        if (!builder.ShouldSerialize("Keepalive")) builder.KeepAlive = 30;
        if (!builder.ShouldSerialize("GSS Encryption Mode")) builder.GssEncryptionMode = GssEncryptionMode.Disable;
        return builder.ConnectionString;
    }
}
