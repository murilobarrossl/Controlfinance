using ControlFinance.API.Data;
using Microsoft.EntityFrameworkCore;

namespace ControlFinance.API.Services;

public static class DefaultBankAccounts
{
    private static readonly string[] KindOrder = ["CONTA_DEPOSITO_A_VISTA", "CONTA_PAGAMENTO_PRE_PAGA", "CONTA_POUPANCA"];

    // Toda escrita da conta padrão (manual ou automática) trava a linha do usuário: as escritas
    // se serializam e o índice único parcial nunca é disputado. NO KEY UPDATE, não UPDATE: não conflita
    // com o FOR KEY SHARE que cada INSERT com FK para Users (transações do sync) segura até o commit,
    // mas continua exclusivo entre estes chamadores e diante do FOR UPDATE da exclusão de conta.
    public static async Task LockUserAsync(AppDbContext db, Guid userId, CancellationToken ct)
    {
        if (db.Database.IsNpgsql())
            await db.Database.ExecuteSqlAsync($"SELECT 1 FROM \"Users\" WHERE \"Id\" = {userId} FOR NO KEY UPDATE", ct);
    }

    // Só vale como padrão a marca numa conta ativa de conexão AUTHORISED, o mesmo critério de
    // GET /polp/integrations: marca restante em conta de autorização encerrada não bloqueia a escolha.
    public static Task<bool> HasEffectiveDefaultAsync(AppDbContext db, Guid userId, CancellationToken ct) =>
        db.BankAccounts.AnyAsync(b => b.UserId == userId && b.IsDefault && b.IsActive
            && db.PolpIntegrations.Any(p => p.UserId == userId && p.PolpIntegrationId == b.PolpIntegrationId && p.Status == "AUTHORISED"), ct);

    // Sem padrão válida (nunca definida, desconectada ou de autorização encerrada), o sync escolhe entre
    // as contas de todas as conexões AUTHORISED, então o resultado não depende de qual banco sincronizou.
    // Uma padrão válida nunca é trocada aqui. A leitura fora da trava evita a transação no caso comum.
    public static async Task AssignIfMissingAsync(AppDbContext db, Guid userId, CancellationToken ct)
    {
        if (await HasEffectiveDefaultAsync(db, userId, ct)) return;

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await LockUserAsync(db, userId, ct);
        if (await HasEffectiveDefaultAsync(db, userId, ct)) return;

        var candidates = await db.BankAccounts.AsNoTracking()
            .Where(b => b.UserId == userId && b.IsActive && b.PolpAccountId != null
                && db.PolpIntegrations.Any(p => p.UserId == userId && p.PolpIntegrationId == b.PolpIntegrationId && p.Status == "AUTHORISED"))
            .Select(b => new { b.Id, b.PolpAccountType, b.PolpAccountSubtype, b.CreatedAt })
            .ToListAsync(ct);
        var chosen = candidates
            .Where(b => !CreditCardAccountDetector.LooksLikeCreditCard(b.PolpAccountType, b.PolpAccountSubtype))
            .OrderBy(b => KindOrder.Contains(b.PolpAccountType) ? Array.IndexOf(KindOrder, b.PolpAccountType) : KindOrder.Length)
            .ThenBy(b => b.CreatedAt)
            .ThenBy(b => b.Id)
            .FirstOrDefault();
        if (chosen is null) return;

        await db.BankAccounts.Where(b => b.UserId == userId && b.IsDefault && b.Id != chosen.Id)
            .ExecuteUpdateAsync(s => s.SetProperty(b => b.IsDefault, false), ct);
        await db.BankAccounts.Where(b => b.Id == chosen.Id && b.UserId == userId)
            .ExecuteUpdateAsync(s => s.SetProperty(b => b.IsDefault, true), ct);
        await tx.CommitAsync(ct);
    }
}
