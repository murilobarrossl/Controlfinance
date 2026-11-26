using System;
using ControlFinance.API.Data;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
#nullable disable
namespace ControlFinance.API.Migrations
{
    [DbContext(typeof(AppDbContext))]
    [Migration("20261124010000_InteractiveConsentChecks")]
    public partial class InteractiveConsentChecks : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(name: "OwnerKey", table: "PolpWebhookEvents", type: "character varying(64)", maxLength: 64, nullable: true);
            migrationBuilder.AddColumn<string>(name: "SourceKey", table: "PolpWebhookEvents", type: "character varying(64)", maxLength: 64, nullable: true);
            migrationBuilder.AddColumn<DateTime>(name: "ExpiresAt", table: "PolpWebhookEvents", type: "timestamp with time zone", nullable: true);

            migrationBuilder.CreateTable(
                name: "PolpCircuitStates",
                columns: table => new
                {
                    Name = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    ConsecutiveFailures = table.Column<int>(type: "integer", nullable: false),
                    OpenUntil = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    ProbeUntil = table.Column<DateTime>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table => table.PrimaryKey("PK_PolpCircuitStates", x => x.Name));
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(name: "PolpCircuitStates");
            migrationBuilder.DropColumn(name: "OwnerKey", table: "PolpWebhookEvents");
            migrationBuilder.DropColumn(name: "SourceKey", table: "PolpWebhookEvents");
            migrationBuilder.DropColumn(name: "ExpiresAt", table: "PolpWebhookEvents");
        }
    }
}
