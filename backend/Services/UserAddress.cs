using System.Text.RegularExpressions;
using ControlFinance.API.DTOs;
using ControlFinance.API.Models;

namespace ControlFinance.API.Services;

public sealed record UserAddressValue(
    string PostalCode, string Street, string Number, string? Complement, string District, string City, string State);

public static partial class UserAddress
{
    public const int StreetMax = 120;
    public const int NumberMax = 20;
    public const int ComplementMax = 60;
    public const int DistrictMax = 80;
    public const int CityMax = 80;

    public static readonly IReadOnlySet<string> States = new HashSet<string>(StringComparer.Ordinal)
    {
        "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA",
        "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO",
    };

    public static string? NormalizePostalCode(string? value)
    {
        if (value is null) return null;
        var digits = NonDigit().Replace(value, "");
        if (digits.Length != 8 || digits == "00000000") return null;
        if (value.Any(c => !char.IsDigit(c) && c != '-' && c != '.' && !char.IsWhiteSpace(c))) return null;
        return digits;
    }

    public static string? NormalizeState(string? value)
    {
        var state = value?.Trim().ToUpperInvariant();
        return state is not null && States.Contains(state) ? state : null;
    }

    public static (UserAddressValue? Value, string? Error) Validate(AddressDto? dto)
    {
        if (dto is null) return (null, "Informe o endereço.");

        var postalCode = NormalizePostalCode(dto.PostalCode);
        if (postalCode is null) return (null, "CEP inválido. Informe os 8 dígitos do CEP.");

        if (Field(dto.Street, StreetMax, "Rua/Logradouro", "Informe a rua/logradouro.", out var street) is { } streetError) return (null, streetError);
        if (Field(dto.Number, NumberMax, "Número do endereço", "Informe o número do endereço.", out var number) is { } numberError) return (null, numberError);
        if (Field(dto.Complement, ComplementMax, "Complemento", null, out var complement) is { } complementError)
            return (null, complementError);
        if (Field(dto.District, DistrictMax, "Bairro", "Informe o bairro.", out var district) is { } districtError) return (null, districtError);
        if (Field(dto.City, CityMax, "Cidade", "Informe a cidade.", out var city) is { } cityError) return (null, cityError);

        if (string.IsNullOrWhiteSpace(dto.State)) return (null, "Informe o estado (UF).");
        var state = NormalizeState(dto.State);
        if (state is null) return (null, "Estado (UF) inválido.");

        return (new UserAddressValue(postalCode, street!, number!, complement, district!, city!, state), null);
    }

    public static void Apply(User user, UserAddressValue address)
    {
        user.AddressPostalCode = address.PostalCode;
        user.AddressStreet = address.Street;
        user.AddressNumber = address.Number;
        user.AddressComplement = address.Complement;
        user.AddressDistrict = address.District;
        user.AddressCity = address.City;
        user.AddressState = address.State;
    }

    public static AddressDto ToDto(User user) => new()
    {
        PostalCode = user.AddressPostalCode,
        Street = user.AddressStreet,
        Number = user.AddressNumber,
        Complement = user.AddressComplement,
        District = user.AddressDistrict,
        City = user.AddressCity,
        State = user.AddressState,
    };

    private static string? Field(string? raw, int max, string label, string? missing, out string? value)
    {
        value = raw is null ? null : Whitespace().Replace(raw, " ").Trim();
        if (string.IsNullOrEmpty(value))
        {
            value = null;
            return missing;
        }
        if (value.Length > max) return $"{label} deve ter no máximo {max} caracteres.";
        if (value.Any(char.IsControl)) return $"{label} contém caracteres inválidos.";
        return null;
    }

    [GeneratedRegex(@"\D")]
    private static partial Regex NonDigit();

    [GeneratedRegex(@"\s+")]
    private static partial Regex Whitespace();
}
