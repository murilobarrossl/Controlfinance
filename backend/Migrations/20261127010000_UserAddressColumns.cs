using ControlFinance.API.Data;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
#nullable disable
namespace ControlFinance.API.Migrations
{
    // Colunas nuláveis e sem valor padrão: contas existentes ficam sem endereço, nunca com um presumido.
    [DbContext(typeof(AppDbContext))]
    [Migration("20261127010000_UserAddressColumns")]
    public partial class UserAddressColumns : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(name: "AddressPostalCodeEncrypted", table: "Users", type: "text", nullable: true);
            migrationBuilder.AddColumn<string>(name: "AddressStreetEncrypted", table: "Users", type: "text", nullable: true);
            migrationBuilder.AddColumn<string>(name: "AddressNumberEncrypted", table: "Users", type: "text", nullable: true);
            migrationBuilder.AddColumn<string>(name: "AddressComplementEncrypted", table: "Users", type: "text", nullable: true);
            migrationBuilder.AddColumn<string>(name: "AddressDistrictEncrypted", table: "Users", type: "text", nullable: true);
            migrationBuilder.AddColumn<string>(name: "AddressCityEncrypted", table: "Users", type: "text", nullable: true);
            migrationBuilder.AddColumn<string>(name: "AddressStateEncrypted", table: "Users", type: "text", nullable: true);
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(name: "AddressPostalCodeEncrypted", table: "Users");
            migrationBuilder.DropColumn(name: "AddressStreetEncrypted", table: "Users");
            migrationBuilder.DropColumn(name: "AddressNumberEncrypted", table: "Users");
            migrationBuilder.DropColumn(name: "AddressComplementEncrypted", table: "Users");
            migrationBuilder.DropColumn(name: "AddressDistrictEncrypted", table: "Users");
            migrationBuilder.DropColumn(name: "AddressCityEncrypted", table: "Users");
            migrationBuilder.DropColumn(name: "AddressStateEncrypted", table: "Users");
        }
    }
}
