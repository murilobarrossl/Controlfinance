using ControlFinance.API.Data;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
#nullable disable
namespace ControlFinance.API.Migrations
{
    // Nulável e sem valor padrão: contas existentes ficam sem celular, nunca com um presumido.
    [DbContext(typeof(AppDbContext))]
    [Migration("20261127020000_UserPhoneColumn")]
    public partial class UserPhoneColumn : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(name: "PhoneEncrypted", table: "Users", type: "text", nullable: true);
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(name: "PhoneEncrypted", table: "Users");
        }
    }
}
