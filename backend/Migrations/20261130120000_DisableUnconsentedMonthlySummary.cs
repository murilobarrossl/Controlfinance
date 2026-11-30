using ControlFinance.API.Data;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
#nullable disable
namespace ControlFinance.API.Migrations
{
    // Decisão do proprietário (30/11/2026, P5): o aviso mensal ligado antes do registro de consentimento não tem
    // prova de consentimento (LGPD art. 8º, § 2º) e é desligado. Só dado, sem mudança de esquema. Não cria
    // consentimento retroativo nem registro de revogação (a pessoa não pediu); quem tem consentimento registrado
    // não é tocado, e quem foi desligado pode ligar de novo em Privacidade e dados, agora com registro.
    [DbContext(typeof(AppDbContext))]
    [Migration("20261130120000_DisableUnconsentedMonthlySummary")]
    public partial class DisableUnconsentedMonthlySummary : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                UPDATE "Users" AS u SET "MonthlySummaryEnabled" = FALSE
                WHERE u."MonthlySummaryEnabled" = TRUE
                  AND NOT EXISTS (
                      SELECT 1 FROM "ConsentRecords" AS c
                      WHERE c."UserId" = u."Id"
                        AND c."Kind" = 'consent'
                        AND c."Reference" = 'monthly_summary_email');
                """);
        }

        // Irreversível de propósito: religar sem consentimento registrado recriaria o problema.
        protected override void Down(MigrationBuilder migrationBuilder)
        {
        }
    }
}
