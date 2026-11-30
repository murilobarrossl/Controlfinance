using ControlFinance.API.Controllers;
using ControlFinance.API.DTOs;
using ControlFinance.API.Models;
using ControlFinance.API.Services;
using ControlFinance.API.Tests.Support;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;

namespace ControlFinance.API.Tests;

public class MonthlySummaryConsentTests
{
    private static AccountController Account(TestDb t) => t.Controller(db => new AccountController(
        db,
        new PolpDisconnectService(db, new NullPolpService(), new IntegrationLock(), NullLogger<PolpDisconnectService>.Instance),
        new SessionValidator(db, new MemoryCache(new MemoryCacheOptions())),
        new RateLimitService(),
        new ConfigurationBuilder().Build()));

    private static NotificationPreferencesDto Prefs(bool monthly, bool dueReminders = true,
        string? version = LegalDocuments.MonthlySummaryConsentVersion) =>
        new() { DueRemindersEnabled = dueReminders, MonthlySummaryEnabled = monthly, MonthlySummaryConsentVersion = version };

    private static List<ConsentRecord> Records(TestDb t)
    {
        using var db = t.NewContext();
        return db.ConsentRecords.Where(c => c.UserId == t.User.Id && c.Reference == ConsentPurposes.MonthlySummaryEmail).ToList();
    }

    [Fact]
    public async Task Ligar_registra_consentimento_com_finalidade_versao_e_data()
    {
        using var t = new TestDb();
        var before = DateTime.UtcNow.AddSeconds(-1);

        Assert.IsType<OkObjectResult>(await Account(t).UpdateNotifications(Prefs(true), default));

        var record = Assert.Single(Records(t));
        Assert.Equal(ConsentKinds.SpecificConsent, record.Kind);
        Assert.Equal(LegalDocuments.MonthlySummaryConsentVersion, record.Version);
        Assert.True(record.AcceptedAt >= before);
        Assert.True(t.User.MonthlySummaryEnabled);
    }

    [Fact]
    public async Task Requisicoes_sem_mudanca_do_aviso_mensal_nao_duplicam_registro()
    {
        using var t = new TestDb();
        var account = Account(t);

        await account.UpdateNotifications(Prefs(true), default);
        await account.UpdateNotifications(Prefs(true), default);
        await account.UpdateNotifications(Prefs(true, dueReminders: false), default);

        Assert.Single(Records(t));
        Assert.False(t.User.DueRemindersEnabled);
    }

    [Fact]
    public async Task Desligar_registra_revogacao_e_preserva_o_consentimento()
    {
        using var t = new TestDb();
        var account = Account(t);

        await account.UpdateNotifications(Prefs(true), default);
        Assert.IsType<OkObjectResult>(await account.UpdateNotifications(Prefs(false, version: null), default));

        var records = Records(t);
        Assert.Equal(2, records.Count);
        Assert.Single(records, r => r.Kind == ConsentKinds.SpecificConsent);
        Assert.Single(records, r => r.Kind == ConsentKinds.ConsentWithdrawal);
        Assert.Equal("revogacao_de_consentimento", ConsentKinds.Manifestation(ConsentKinds.ConsentWithdrawal));
        Assert.False(t.User.MonthlySummaryEnabled);
    }

    [Fact]
    public async Task Ligar_com_texto_desatualizado_e_recusado_sem_gravar_nada()
    {
        using var t = new TestDb();

        Assert.IsType<BadRequestObjectResult>(await Account(t).UpdateNotifications(Prefs(true, version: "2000-01-01"), default));

        Assert.Empty(Records(t));
        using var db = t.NewContext();
        Assert.False(db.Users.Single(u => u.Id == t.User.Id).MonthlySummaryEnabled);
    }
}
