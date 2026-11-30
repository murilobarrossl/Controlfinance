using ControlFinance.API.DTOs;
using ControlFinance.API.Services;
using ControlFinance.API.Tests.Support;
using Microsoft.EntityFrameworkCore;

namespace ControlFinance.API.Tests;

public class UserAddressTests
{
    private static AddressDto Valid() => new()
    {
        PostalCode = " 01001-000 ", Street = "  Praça   da Sé ", Number = "1", Complement = " ", District = "Sé", City = "São Paulo", State = " sp ",
    };

    [Fact]
    public void Normaliza_cep_uf_e_espacos_e_complemento_vazio_vira_nulo()
    {
        var (value, error) = UserAddress.Validate(Valid());

        Assert.Null(error);
        Assert.Equal(new UserAddressValue("01001000", "Praça da Sé", "1", null, "Sé", "São Paulo", "SP"), value);
    }

    [Theory]
    [InlineData("0100100")]
    [InlineData("010010000")]
    [InlineData("00000-000")]
    [InlineData("01001-00a")]
    [InlineData(null)]
    public void Recusa_cep_invalido(string? postalCode)
    {
        var dto = Valid();
        dto.PostalCode = postalCode;
        Assert.Null(UserAddress.Validate(dto).Value);
    }

    [Theory]
    [InlineData("XX")]
    [InlineData("São Paulo")]
    [InlineData("")]
    public void Recusa_uf_fora_da_lista(string state)
    {
        var dto = Valid();
        dto.State = state;
        Assert.Null(UserAddress.Validate(dto).Value);
    }

    [Fact]
    public void Recusa_obrigatorio_ausente_campo_longo_e_caractere_de_controle()
    {
        foreach (var change in new Action<AddressDto>[]
        {
            d => d.Street = " ",
            d => d.Number = null,
            d => d.District = "",
            d => d.City = null,
            d => d.Street = new string('a', UserAddress.StreetMax + 1),
            d => d.Number = new string('1', UserAddress.NumberMax + 1),
            d => d.Complement = new string('a', UserAddress.ComplementMax + 1),
            d => d.City = "São\0Paulo",
        })
        {
            var dto = Valid();
            change(dto);
            Assert.Null(UserAddress.Validate(dto).Value);
        }
        Assert.NotNull(UserAddress.Validate(null).Error);
    }

    [Fact]
    public async Task Endereco_fica_cifrado_no_banco_e_conta_antiga_continua_sem_endereco()
    {
        using var t = new TestDb();
        Assert.Null(t.User.AddressPostalCode);

        UserAddress.Apply(t.User, UserAddress.Validate(Valid()).Value!);
        await t.Db.SaveChangesAsync();

        await using var db = t.NewContext();
        var stored = await db.Users.AsNoTracking().SingleAsync(u => u.Id == t.User.Id);
        Assert.Equal("Praça da Sé", stored.AddressStreet);

        await using var command = t.Db.Database.GetDbConnection().CreateCommand();
        command.CommandText = "SELECT AddressStreetEncrypted FROM Users WHERE AddressStreetEncrypted IS NOT NULL";
        var raw = (string?)await command.ExecuteScalarAsync();
        Assert.NotNull(raw);
        Assert.DoesNotContain("Praça", raw);
    }
}
