using System.Collections.Concurrent;
using System.Reflection;
using System.Text.Json;
using ControlFinance.API.Controllers;
using ControlFinance.API.Models;
using ControlFinance.API.Services;
using ControlFinance.API.Tests.Support;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;

namespace ControlFinance.API.Tests;

// Proxy em vez de classe concreta: o controller só usa CreateConsent/GetConsent, e qualquer outra
// chamada à Polp (ex.: um sync disparado no request) falha o teste.
public class FakePolpProxy : DispatchProxy
{
    public ConcurrentQueue<string> Calls { get; } = new();
    public PolpConsentDto? Consent { get; set; }
    public Action? DuringGetConsent { get; set; }
    public Exception? CreateConsentError { get; set; }
    public CreatePolpConsentRequest? LastCreateRequest { get; set; }
    public List<PolpInstitutionDto> Institutions { get; } = [];

    protected override object? Invoke(MethodInfo? method, object?[]? args)
    {
        Calls.Enqueue(method!.Name);
        if (method.Name == nameof(IPolpService.GetConsentAsync)) DuringGetConsent?.Invoke();
        if (method.Name == nameof(IPolpService.CreateConsentAsync))
        {
            LastCreateRequest = (CreatePolpConsentRequest)args![0]!;
            if (CreateConsentError is not null) throw CreateConsentError;
            // A API real devolve o consentimento da instituição pedida.
            if (Consent is not null) Consent.InstitutionId = LastCreateRequest.InstitutionId;
        }
        return method.Name switch
        {
            nameof(IPolpService.CreateConsentAsync) or nameof(IPolpService.GetConsentAsync) => Task.FromResult(Consent!),
            nameof(IPolpService.GetInstitutionsAsync) => Task.FromResult(Institutions),
            _ => throw new NotSupportedException(method.Name)
        };
    }

    public static (IPolpService Service, FakePolpProxy Fake) Create()
    {
        var service = Create<IPolpService, FakePolpProxy>();
        return (service, (FakePolpProxy)(object)service);
    }
}

public class PolpControllerInboxTests
{
    private const string Cpf = "52998224725";
    private const string Cnpj = "11222333000181";
    private const string OperatorCpf = "52998224725";

    private static (PolpController Controller, FakePolpProxy Polp) Build(InboxHarness h)
    {
        var (service, fake) = FakePolpProxy.Create();
        var cache = new MemoryCache(new MemoryCacheOptions());
        var controller = h.T.Controller(db => new PolpController(
            db, service,
            new InstitutionNameResolver(service, cache, new ListLogger<InstitutionNameResolver>()),
            h.T.Encryption,
            null!,
            h.Inbox,
            cache));
        return (controller, fake);
    }

    // Instituição das conexões de teste: o consentimento consultado precisa trazer a mesma.
    private static readonly Guid TestInstitution = Guid.Parse("6f1c2a4e-0d5b-4e7a-9a43-2b8f1c7d9e10");

    private static PolpConsentDto Consent(Guid id, string status) => new()
    {
        Id = id,
        InstitutionId = TestInstitution,
        Status = status,
        ExecutionStatus = "AWAITING_RESOURCES",
        Institution = new PolpConsentInstitutionDto { Name = "Banco Teste" }
    };

    private static JsonElement Json(IActionResult result) =>
        JsonSerializer.SerializeToElement(Assert.IsType<OkObjectResult>(result).Value);

    private static PolpIntegration AddIntegration(InboxHarness h, string status, bool synced, bool enrichmentPending = false,
        string? executionStatus = "SUCCESS", DateTime? updatedAt = null)
    {
        var integration = new PolpIntegration
        {
            UserId = h.T.User.Id, PolpIntegrationId = Guid.NewGuid(), InstitutionId = TestInstitution,
            InstitutionName = "Banco Teste", Status = status, ExecutionStatus = executionStatus,
            SyncedLocally = synced, EnrichmentPending = enrichmentPending,
            UpdatedAt = updatedAt ?? DateTime.UtcNow
        };
        h.T.Db.PolpIntegrations.Add(integration);
        h.T.Db.SaveChanges();
        return integration;
    }

    [Fact]
    public async Task Connect_com_consentimento_AUTHORISED_enfileira_internal_backfill_sem_sincronizar_no_request()
    {
        using var h = new InboxHarness();
        h.T.User.DocumentHash = h.T.Encryption.ComputeLookupHash(Cpf);
        h.T.Db.SaveChanges();
        var (controller, polp) = Build(h);
        var consentId = Guid.NewGuid();
        polp.Consent = Consent(consentId, "AUTHORISED");

        var result = await controller.Connect(
            new PolpConnectDto(Guid.NewGuid().ToString(), Cpf, LegalDocuments.BankConnectionNoticeVersion), default);

        var json = Json(result);
        Assert.Equal("AUTHORISED", json.GetProperty("status").GetString());
        Assert.Equal(consentId, json.GetProperty("polpIntegrationId").GetGuid());
        Assert.True(json.TryGetProperty("integrationId", out _));
        Assert.True(json.TryGetProperty("urlToAuthenticate", out _));

        var queued = h.Rows();
        var row = Assert.Single(queued, e => e.Event == PolpInternalEvents.Backfill);
        Assert.Contains(queued, e => e.Event == PolpInternalEvents.ConsentMetadata && e.ResourceId == consentId.ToString("D"));
        Assert.Contains(queued, e => e.Event == PolpInternalEvents.InvestmentDiscovery
            && e.ResourceId == json.GetProperty("integrationId").GetGuid().ToString("D"));
        Assert.Equal(PolpInternalEvents.Backfill, row.Event);
        Assert.Equal("consents", row.Resource);
        Assert.Equal(consentId.ToString("D"), row.ResourceId);
        Assert.Null(row.QueryParameters);
        Assert.Equal(PolpWebhookEventStatus.Pending, row.Status);

        await Task.Delay(50);
        // A lista pública de instituições (tipo PF/PJ) é consultada antes; dado de conta nenhum é lido no request.
        Assert.Equal([nameof(IPolpService.CreateConsentAsync)],
            polp.Calls.Where(c => c != nameof(IPolpService.GetInstitutionsAsync)).ToArray());
    }

    [Fact]
    public async Task Connect_de_empresa_sem_cpf_do_operador_recusa_sem_chamar_a_Polp()
    {
        using var h = new InboxHarness();
        h.T.User.DocumentHash = h.T.Encryption.ComputeLookupHash(Cnpj);
        h.T.Db.SaveChanges();
        var (controller, polp) = Build(h);

        var result = await controller.Connect(
            new PolpConnectDto(Guid.NewGuid().ToString(), Cnpj, LegalDocuments.BankConnectionNoticeVersion), default);

        Assert.IsType<BadRequestObjectResult>(result);
        Assert.Empty(polp.Calls);
    }

    [Fact]
    public async Task Connect_de_empresa_manda_cnpj_e_cpf_do_operador_a_Polp()
    {
        using var h = new InboxHarness();
        h.T.User.DocumentHash = h.T.Encryption.ComputeLookupHash(Cnpj);
        h.T.Db.SaveChanges();
        var (controller, polp) = Build(h);
        polp.Consent = Consent(Guid.NewGuid(), "AWAITING_AUTHORIZATION");

        Json(await controller.Connect(
            new PolpConnectDto(Guid.NewGuid().ToString(), Cnpj, LegalDocuments.BankConnectionNoticeVersion, OperatorCpf), default));

        Assert.Equal(Cnpj, polp.LastCreateRequest!.Document);
        Assert.Equal(OperatorCpf, polp.LastCreateRequest.OperatorCpf);
    }

    [Theory]
    [InlineData(Cpf, null, "BUSINESS")]
    [InlineData(Cnpj, OperatorCpf, "PERSONAL")]
    public async Task Connect_em_banco_que_nao_atende_o_tipo_do_titular_recusa_sem_criar_consentimento(
        string document, string? operatorCpf, string institutionType)
    {
        using var h = new InboxHarness();
        h.T.User.DocumentHash = h.T.Encryption.ComputeLookupHash(document);
        h.T.Db.SaveChanges();
        var (controller, polp) = Build(h);
        var institution = Guid.NewGuid();
        polp.Institutions.Add(new PolpInstitutionDto { Id = institution, Name = "Banco", Type = institutionType });
        polp.Consent = Consent(Guid.NewGuid(), "AWAITING_AUTHORIZATION");

        var result = await controller.Connect(
            new PolpConnectDto(institution.ToString(), document, LegalDocuments.BankConnectionNoticeVersion, operatorCpf), default);

        Assert.IsType<BadRequestObjectResult>(result);
        Assert.DoesNotContain(nameof(IPolpService.CreateConsentAsync), polp.Calls);
        Assert.False(await h.T.NewContext().PolpIntegrations.AnyAsync());
    }

    [Theory]
    [InlineData(Cpf, null, "PERSONAL")]
    [InlineData(Cpf, null, "BOTH")]
    [InlineData(Cnpj, OperatorCpf, "BUSINESS")]
    [InlineData(Cnpj, OperatorCpf, "BOTH")]
    [InlineData(Cnpj, OperatorCpf, null)]
    public async Task Connect_em_banco_compativel_ou_de_tipo_desconhecido_segue_para_a_Polp(
        string document, string? operatorCpf, string? institutionType)
    {
        using var h = new InboxHarness();
        h.T.User.DocumentHash = h.T.Encryption.ComputeLookupHash(document);
        h.T.Db.SaveChanges();
        var (controller, polp) = Build(h);
        var institution = Guid.NewGuid();
        if (institutionType is not null)
            polp.Institutions.Add(new PolpInstitutionDto { Id = institution, Name = "Banco", Type = institutionType });
        polp.Consent = Consent(Guid.NewGuid(), "AWAITING_AUTHORIZATION");

        Json(await controller.Connect(
            new PolpConnectDto(institution.ToString(), document, LegalDocuments.BankConnectionNoticeVersion, operatorCpf), default));

        Assert.Equal(document, polp.LastCreateRequest!.Document);
    }

    [Fact]
    public async Task Connect_de_empresa_com_CNPJ_de_outra_empresa_e_recusado_sem_chamar_a_Polp()
    {
        using var h = new InboxHarness();
        h.T.User.DocumentHash = h.T.Encryption.ComputeLookupHash(Cnpj);
        h.T.User.DocumentType = DocumentTypes.Cnpj;
        h.T.Db.SaveChanges();
        var (controller, polp) = Build(h);
        polp.Consent = Consent(Guid.NewGuid(), "AWAITING_AUTHORIZATION");
        const string otherCompanyCnpj = "31872495000104";

        var result = await controller.Connect(
            new PolpConnectDto(Guid.NewGuid().ToString(), otherCompanyCnpj, LegalDocuments.BankConnectionNoticeVersion, OperatorCpf), default);

        Assert.IsType<BadRequestObjectResult>(result);
        Assert.Contains("empresa cadastrada", Http.Json(result));
        Assert.DoesNotContain(otherCompanyCnpj, Http.Json(result));
        Assert.Empty(polp.Calls);
    }

    [Fact]
    public async Task Lista_de_bancos_so_repassa_logo_https()
    {
        using var h = new InboxHarness();
        var (controller, polp) = Build(h);
        polp.Institutions.Add(new PolpInstitutionDto { Id = Guid.NewGuid(), Name = "Seguro", LogoUrl = "https://banco.example/logo.svg" });
        polp.Institutions.Add(new PolpInstitutionDto { Id = Guid.NewGuid(), Name = "Http", LogoUrl = "http://banco.example/logo.svg" });
        polp.Institutions.Add(new PolpInstitutionDto { Id = Guid.NewGuid(), Name = "Script", LogoUrl = "javascript:alert(1)" });
        polp.Institutions.Add(new PolpInstitutionDto { Id = Guid.NewGuid(), Name = "Relativa", LogoUrl = "/logo.svg" });

        var json = Http.Json(await controller.GetConnectors(default));

        Assert.Contains("https://banco.example/logo.svg", json);
        Assert.DoesNotContain("http://banco.example", json);
        Assert.DoesNotContain("javascript:", json);
        Assert.Single(System.Text.RegularExpressions.Regex.Matches(json, "\"logoUrl\":\""));
    }

    [Fact]
    public async Task Connect_pessoa_fisica_nao_manda_cpf_de_operador()
    {
        using var h = new InboxHarness();
        h.T.User.DocumentHash = h.T.Encryption.ComputeLookupHash(Cpf);
        h.T.Db.SaveChanges();
        var (controller, polp) = Build(h);
        polp.Consent = Consent(Guid.NewGuid(), "AWAITING_AUTHORIZATION");

        Json(await controller.Connect(
            new PolpConnectDto(Guid.NewGuid().ToString(), Cpf, LegalDocuments.BankConnectionNoticeVersion, OperatorCpf), default));

        Assert.Null(polp.LastCreateRequest!.OperatorCpf);
    }

    [Fact]
    public async Task Connect_com_422_da_Polp_vira_400_com_mensagem_clara_e_nao_502()
    {
        using var h = new InboxHarness();
        h.T.User.DocumentHash = h.T.Encryption.ComputeLookupHash(Cpf);
        h.T.Db.SaveChanges();
        var (controller, polp) = Build(h);
        polp.CreateConsentError = new HttpRequestException("Falha ao criar consentimento na Polp (HTTP 422).", null, System.Net.HttpStatusCode.UnprocessableEntity);

        var result = await controller.Connect(
            new PolpConnectDto(Guid.NewGuid().ToString(), Cpf, LegalDocuments.BankConnectionNoticeVersion), default);

        Assert.IsType<BadRequestObjectResult>(result);
    }

    [Fact]
    public async Task Connect_com_falha_real_da_Polp_continua_502()
    {
        using var h = new InboxHarness();
        h.T.User.DocumentHash = h.T.Encryption.ComputeLookupHash(Cpf);
        h.T.Db.SaveChanges();
        var (controller, polp) = Build(h);
        polp.CreateConsentError = new HttpRequestException("Falha ao criar consentimento na Polp (HTTP 503).", null, System.Net.HttpStatusCode.ServiceUnavailable);

        var result = await controller.Connect(
            new PolpConnectDto(Guid.NewGuid().ToString(), Cpf, LegalDocuments.BankConnectionNoticeVersion), default);

        Assert.Equal(502, Assert.IsType<ObjectResult>(result).StatusCode);
    }

    [Fact]
    public async Task Connect_aguardando_autorizacao_nao_enfileira()
    {
        using var h = new InboxHarness();
        h.T.User.DocumentHash = h.T.Encryption.ComputeLookupHash(Cpf);
        h.T.Db.SaveChanges();
        var (controller, polp) = Build(h);
        polp.Consent = Consent(Guid.NewGuid(), "AWAITING_AUTHORIZATION");

        Json(await controller.Connect(
            new PolpConnectDto(Guid.NewGuid().ToString(), Cpf, LegalDocuments.BankConnectionNoticeVersion), default));

        Assert.Empty(h.Rows());
    }

    [Fact]
    public async Task Status_que_vira_AUTHORISED_enfileira_backfill()
    {
        using var h = new InboxHarness();
        var integration = AddIntegration(h, "AWAITING_AUTHORIZATION", synced: false, updatedAt: DateTime.UtcNow.AddMinutes(-1));
        var (controller, polp) = Build(h);
        polp.Consent = Consent(integration.PolpIntegrationId, "AUTHORISED");

        var json = Json(await controller.ResumeAuthorization(integration.Id, default));

        Assert.Equal("syncing", json.GetProperty("status").GetString());
        var row = Assert.Single(h.Rows(), e => e.Event == PolpInternalEvents.Backfill);
        Assert.Contains(h.Rows(), e => e.Event == PolpInternalEvents.InvestmentDiscovery && e.ResourceId == integration.Id.ToString("D"));
        Assert.Equal(PolpInternalEvents.Backfill, row.Event);
        Assert.Equal(integration.PolpIntegrationId.ToString("D"), row.ResourceId);
    }

    [Fact]
    public async Task Status_le_so_o_banco_local_e_nao_chama_a_Polp()
    {
        using var h = new InboxHarness();
        var integration = AddIntegration(h, "AWAITING_AUTHORIZATION", synced: false, updatedAt: DateTime.UtcNow.AddMinutes(-1));
        var (controller, polp) = Build(h);
        polp.Consent = Consent(integration.PolpIntegrationId, "AUTHORISED");

        var json = Json(await controller.GetIntegrationStatus(integration.Id, default));

        Assert.Equal("waiting_user_input", json.GetProperty("status").GetString());
        Assert.Empty(polp.Calls);
        Assert.Empty(h.Rows());
    }

    [Fact]
    public async Task Pedido_de_verificacao_vai_para_a_fila_interativa_uma_vez_por_intervalo()
    {
        using var h = new InboxHarness();
        var integration = AddIntegration(h, "AWAITING_AUTHORIZATION", synced: false, updatedAt: DateTime.UtcNow.AddMinutes(-1));
        var (controller, polp) = Build(h);

        await controller.RequestStatusCheck(integration.Id, default);
        await controller.RequestStatusCheck(integration.Id, default);

        var row = Assert.Single(h.Rows());
        Assert.Equal(PolpInternalEvents.ConsentStatus, row.Event);
        Assert.Equal(PolpInboxPriority.Interactive, row.Priority);
        Assert.Empty(polp.Calls);
    }

    [Fact]
    public async Task GetIntegrations_nao_dispara_sync_e_enrichmentPending_vem_da_coluna()
    {
        using var h = new InboxHarness();
        var pendingEnrichment = AddIntegration(h, "AUTHORISED", synced: true, enrichmentPending: true, executionStatus: "SUCCESS");
        var partialButEnriched = AddIntegration(h, "AUTHORISED", synced: true, enrichmentPending: false, executionStatus: "PARTIAL_SUCCESS");
        var neverSynced = AddIntegration(h, "AUTHORISED", synced: false);
        var a = h.T.AddAccount("Conta A", polpAccountId: Guid.NewGuid());
        var b = h.T.AddAccount("Conta B", polpAccountId: Guid.NewGuid());
        var c = h.T.AddAccount("Conta C", polpAccountId: Guid.NewGuid());
        a.PolpIntegrationId = pendingEnrichment.PolpIntegrationId;
        b.PolpIntegrationId = partialButEnriched.PolpIntegrationId;
        c.PolpIntegrationId = neverSynced.PolpIntegrationId;
        h.T.Db.SaveChanges();
        var (controller, polp) = Build(h);

        var json = Json(await controller.GetIntegrations(default));

        var byId = json.EnumerateArray().ToDictionary(e => e.GetProperty("Id").GetGuid());
        Assert.True(byId[a.Id].GetProperty("enrichmentPending").GetBoolean());
        Assert.False(byId[b.Id].GetProperty("enrichmentPending").GetBoolean());
        Assert.False(byId[c.Id].GetProperty("enrichmentPending").GetBoolean());
        Assert.Equal(pendingEnrichment.Id, byId[a.Id].GetProperty("localIntegrationId").GetGuid());

        await Task.Delay(50);
        Assert.Empty(h.Rows());
        Assert.Empty(polp.Calls);
    }

    private static void MarkDisconnectPending(InboxHarness h, Guid integrationId)
    {
        using var other = h.NewContext();
        var row = other.PolpIntegrations.Single(p => p.Id == integrationId);
        row.Status = PolpDisconnectService.PendingStatus;
        other.SaveChanges();
    }

    private static PolpIntegration Reload(InboxHarness h, Guid integrationId)
    {
        using var db = h.NewContext();
        return db.PolpIntegrations.AsNoTracking().Single(p => p.Id == integrationId);
    }

    [Fact]
    public async Task Desconexao_durante_a_consulta_de_status_nao_ressuscita_a_integracao()
    {
        using var h = new InboxHarness();
        var integration = AddIntegration(h, "AWAITING_AUTHORIZATION", synced: false, updatedAt: DateTime.UtcNow.AddMinutes(-1));
        var (controller, polp) = Build(h);
        polp.Consent = Consent(integration.PolpIntegrationId, "AUTHORISED");
        polp.DuringGetConsent = () => MarkDisconnectPending(h, integration.Id);

        var result = await controller.ResumeAuthorization(integration.Id, default);

        Assert.IsType<NotFoundResult>(result);
        Assert.Equal(PolpDisconnectService.PendingStatus, Reload(h, integration.Id).Status);
        Assert.Empty(h.Rows());
    }

    [Fact]
    public async Task Consulta_de_status_grava_enrichmentPending_das_flags()
    {
        using var h = new InboxHarness();
        var integration = AddIntegration(h, "AWAITING_AUTHORIZATION", synced: false, updatedAt: DateTime.UtcNow.AddMinutes(-1));
        var (controller, polp) = Build(h);
        polp.Consent = Consent(integration.PolpIntegrationId, "AWAITING_AUTHORIZATION");
        polp.Consent.Flags = ["ERROR_PROCESSING_CATEGORIES"];

        var json = Json(await controller.ResumeAuthorization(integration.Id, default));

        Assert.Equal("waiting_user_input", json.GetProperty("status").GetString());
        Assert.True(Reload(h, integration.Id).EnrichmentPending);
        Assert.Empty(h.Rows());
    }

    [Fact]
    public async Task Connect_sobre_linha_DISCONNECT_PENDING_responde_409_e_nao_reativa()
    {
        using var h = new InboxHarness();
        h.T.User.DocumentHash = h.T.Encryption.ComputeLookupHash(Cpf);
        h.T.Db.SaveChanges();
        var integration = AddIntegration(h, PolpDisconnectService.PendingStatus, synced: false);
        var (controller, polp) = Build(h);
        polp.Consent = Consent(integration.PolpIntegrationId, "AUTHORISED");

        var result = await controller.Connect(
            new PolpConnectDto(integration.InstitutionId.ToString(), Cpf, LegalDocuments.BankConnectionNoticeVersion), default);

        var conflict = Assert.IsType<ConflictObjectResult>(result);
        var body = JsonSerializer.SerializeToElement(conflict.Value);
        Assert.Equal("Não foi possível iniciar a conexão com o banco.", body.GetProperty("message").GetString());
        Assert.Single(body.EnumerateObject());
        Assert.Equal(PolpDisconnectService.PendingStatus, Reload(h, integration.Id).Status);
        Assert.Empty(h.Rows());
    }

    [Fact]
    public async Task Connect_reaproveita_linha_ativa_e_atualiza_status()
    {
        using var h = new InboxHarness();
        h.T.User.DocumentHash = h.T.Encryption.ComputeLookupHash(Cpf);
        h.T.Db.SaveChanges();
        var integration = AddIntegration(h, "AWAITING_AUTHORIZATION", synced: false, updatedAt: DateTime.UtcNow.AddHours(-2));
        var (controller, polp) = Build(h);
        polp.Consent = Consent(integration.PolpIntegrationId, "AUTHORISED");

        var json = Json(await controller.Connect(
            new PolpConnectDto(integration.InstitutionId.ToString(), Cpf, LegalDocuments.BankConnectionNoticeVersion), default));

        Assert.Equal(integration.Id, json.GetProperty("integrationId").GetGuid());
        Assert.Equal("AUTHORISED", Reload(h, integration.Id).Status);
        Assert.Contains(h.Rows(), e => e.Event == PolpInternalEvents.Backfill);
        Assert.Contains(h.Rows(), e => e.Event == PolpInternalEvents.InvestmentDiscovery && e.ResourceId == integration.Id.ToString("D"));
        using var db = h.NewContext();
        Assert.Single(db.ConsentRecords.Where(c => c.UserId == h.T.User.Id));
    }

    // Enquanto a revogação anterior está pendente, o avoidDuplicates da Polp pode devolver o mesmo
    // consentimento: reaproveitá-lo traria de volta uma conexão que o usuário mandou desfazer.
    [Fact]
    public async Task Reconexao_de_consentimento_em_revogacao_e_recusada_e_mantem_o_marcador()
    {
        using var h = new InboxHarness();
        h.T.User.DocumentHash = h.T.Encryption.ComputeLookupHash(Cpf);
        h.T.Db.SaveChanges();
        var consentId = Guid.NewGuid();
        var otherId = Guid.NewGuid();
        using (var db = h.NewContext())
            await RemovedPolpResources.MarkAsync(db, [consentId, otherId], InboxHarness.Start, default);
        var (controller, polp) = Build(h);
        polp.Consent = Consent(consentId, "AUTHORISED");

        var result = await controller.Connect(
            new PolpConnectDto(Guid.NewGuid().ToString(), Cpf, LegalDocuments.BankConnectionNoticeVersion), default);

        Assert.IsType<ConflictObjectResult>(result);
        Assert.Empty(h.Rows());
        using (var db = h.NewContext())
        {
            Assert.Equal(new[] { consentId, otherId }.OrderBy(x => x), db.RemovedPolpResources.Select(r => r.PolpId).AsEnumerable().OrderBy(x => x));
            Assert.False(db.PolpIntegrations.Any(p => p.PolpIntegrationId == consentId));
        }
    }
}
