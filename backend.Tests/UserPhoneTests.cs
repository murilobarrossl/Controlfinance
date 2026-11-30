using ControlFinance.API.Services;

namespace ControlFinance.API.Tests;

public class UserPhoneTests
{
    [Theory]
    [InlineData("(11) 98765-4321", "11987654321")]
    [InlineData("11987654321", "11987654321")]
    [InlineData("+55 (21) 99876-5432", "21998765432")]
    public void Normaliza_para_os_11_digitos(string input, string expected) =>
        Assert.Equal(expected, UserPhone.Validate(input).Value);

    [Theory]
    [InlineData("(11) 3876-5432")]
    [InlineData("(11) 88765-4321")]
    [InlineData("(20) 98765-4321")]
    [InlineData("(10) 98765-4321")]
    [InlineData("1198765432")]
    [InlineData("119876543210")]
    [InlineData("(11) 9876a-4321")]
    [InlineData("(11) ٩٨٧٦٥-٤٣٢١")]
    public void Recusa_numero_que_nao_e_celular_valido(string input)
    {
        var (value, error) = UserPhone.Validate(input);
        Assert.Null(value);
        Assert.NotNull(error);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public void Ausente_ou_vazio_e_aceito_como_nulo(string? input)
    {
        var (value, error) = UserPhone.Validate(input);
        Assert.Null(value);
        Assert.Null(error);
    }
}
