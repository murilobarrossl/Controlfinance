using ControlFinance.API.Controllers;
using ControlFinance.API.Tests.Support;
using Microsoft.AspNetCore.Mvc;

namespace ControlFinance.API.Tests;

public class BankAccountDetailTests
{
    [Fact]
    public async Task Detalhe_responde_conta_ativa_e_nao_encontra_conta_de_autorizacao_encerrada()
    {
        using var t = new TestDb();
        var active = t.AddAccount("Ativa");
        var inactive = t.AddAccount("Encerrada", active: false);
        var controller = t.Controller(db => new BankAccountsController(db));

        Assert.IsType<OkObjectResult>(await controller.GetById(active.Id));
        Assert.IsType<NotFoundResult>(await controller.GetById(inactive.Id));
        using var db = t.NewContext();
        Assert.True(db.BankAccounts.Any(b => b.Id == inactive.Id));
    }
}
