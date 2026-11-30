namespace ControlFinance.API.Models;

public class User
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string Name { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;

    /// <summary>
    /// LEGADO — CPF/CNPJ em texto recuperável (cifrado com AES-GCM). Não é mais gravado: o único
    /// uso real do documento em claro era mandar pra Polp ao conectar um banco, e isso agora usa
    /// o documento digitado pelo usuário naquele momento (só em memória, conferido contra
    /// DocumentHash). PrivacyBackfill zera esse campo nas linhas antigas; a coluna sai numa
    /// migration seguinte, depois que o backfill tiver rodado em produção.
    /// </summary>
    public string? Document { get; set; }

    /// <summary>
    /// Hash determinístico do documento (HMAC-SHA256 com chave do servidor), usado só para
    /// login por CPF/CNPJ, unicidade e pra conferir o documento digitado ao conectar um banco.
    /// É dado pseudonimizado (não anônimo): quem tiver a chave consegue testar documentos.
    /// </summary>
    public string DocumentHash { get; set; } = string.Empty;

    /// <summary>"CPF" ou "CNPJ". Substitui o documento inteiro no único uso que precisava dele
    /// guardado: o chute inicial de conta pessoal/empresa (AccountOwnershipDefault).</summary>
    public string? DocumentType { get; set; }

    public string PasswordHash { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public bool IsActive { get; set; } = true;

    /// <summary>
    /// Incrementado em "sair de todos os dispositivos": todo JWT carrega a versão em que foi
    /// emitido, e a validação recusa tokens de versão anterior. Sem isso só dava pra revogar o
    /// token da sessão atual (por JTI), as outras sessões continuavam válidas até expirar.
    /// </summary>
    public int TokenVersion { get; set; }

    /// <summary>Última atividade autenticada do próprio usuário (login ou sessão em uso), em UTC e com
    /// granularidade de horas (UserActivity). Processos automáticos nunca gravam aqui.</summary>
    public DateTime LastActivityAt { get; set; } = DateTime.UtcNow;

    /// <summary>Avisos de exclusão por inatividade já enviados (0 a 3), ou 4 quando a exclusão já começou
    /// (InactiveAccountService.DeletionStartedStage), para o LastActivityAt guardado em
    /// InactivityNoticeEpoch; outra atividade invalida a sequência. InactivityDeletionAt é a data
    /// informada no último aviso.</summary>
    public int InactivityNoticeStage { get; set; }
    public DateTime? InactivityNoticeEpoch { get; set; }
    public DateTime? InactivityDeletionAt { get; set; }

    /// <summary>Quando a conta foi reservada para exclusão por inatividade (IsActive = false). A exclusão só
    /// acontece numa rodada posterior, depois da confirmação final sob trava de linha.</summary>
    public DateTime? InactivityDeletionClaimedAt { get; set; }

    /// <summary>Lembrete por e-mail de contas pendentes perto do vencimento (padrão: ligado,
    /// é a funcionalidade anunciada; o usuário pode desligar em Privacidade e dados).</summary>
    public bool DueRemindersEnabled { get; set; } = true;

    /// <summary>Aviso mensal por e-mail (padrão: desligado, só com opt-in explícito).</summary>
    public bool MonthlySummaryEnabled { get; set; }

    /// <summary>Quando o e-mail de resumo mensal foi enviado pela última vez (evita reenvio no mesmo mês).</summary>
    public DateTime? LastMonthlySummarySentAt { get; set; }

    /// <summary>Primeiro dia do último mês (no calendário local do usuário) já tratado pelo aviso
    /// mensal. Nulo em quem só tem LastMonthlySummarySentAt, gravado antes do fuso por usuário.</summary>
    public DateOnly? LastMonthlySummaryMonth { get; set; }

    /// <summary>Dia local do último lembrete de vencimento enviado: no máximo um por dia local.</summary>
    public DateOnly? LastDueReminderLocalDate { get; set; }

    /// <summary>Fuso IANA do navegador do usuário, atualizado a cada login. Define o "hoje" de
    /// vencimentos e parcelas (ver UserClock).</summary>
    public string TimeZone { get; set; } = Services.UserClock.DefaultTimeZoneId;

    /// <summary>Celular (11 dígitos), cifrado. Coleta desativada em 30/11/2026: nenhuma rota grava este campo; a coluna
    /// fica para reuso e só guarda o que tiver sido informado antes.</summary>
    public string? Phone { get; set; }

    /// <summary>Endereço cadastral (empresa, no CNPJ), cifrado. Coleta desativada em 30/11/2026: nenhuma rota grava
    /// estes campos; as colunas ficam para reuso e só guardam o que tiver sido informado antes.</summary>
    public string? AddressPostalCode { get; set; }
    public string? AddressStreet { get; set; }
    public string? AddressNumber { get; set; }
    public string? AddressComplement { get; set; }
    public string? AddressDistrict { get; set; }
    public string? AddressCity { get; set; }
    public string? AddressState { get; set; }
}
