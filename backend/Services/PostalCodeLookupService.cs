using System.Text.Json;
using ControlFinance.API.DTOs;
using Microsoft.Extensions.Caching.Memory;

namespace ControlFinance.API.Services;

public enum PostalCodeLookupOutcome { Found, NotFound, Unavailable }

// A consulta sai do servidor para o ViaCEP levar só o CEP, nunca o IP ou o navegador de quem digitou.
// Logs nunca levam o CEP.
public class PostalCodeLookupService(HttpClient http, IMemoryCache cache, ILogger<PostalCodeLookupService> logger)
{
    private static readonly TimeSpan FoundCacheDuration = TimeSpan.FromDays(7);
    private static readonly TimeSpan NotFoundCacheDuration = TimeSpan.FromDays(1);

    public async Task<(PostalCodeLookupOutcome Outcome, PostalCodeLookupDto? Address)> LookupAsync(string postalCode, CancellationToken ct)
    {
        var key = $"postal-code:{postalCode}";
        if (cache.TryGetValue(key, out PostalCodeLookupDto? cached))
            return cached is null ? (PostalCodeLookupOutcome.NotFound, null) : (PostalCodeLookupOutcome.Found, cached);

        try
        {
            using var response = await http.GetAsync($"ws/{postalCode}/json/", ct);
            if (!response.IsSuccessStatusCode)
            {
                logger.LogWarning("Consulta de CEP respondeu {Status}", (int)response.StatusCode);
                return (PostalCodeLookupOutcome.Unavailable, null);
            }

            await using var stream = await response.Content.ReadAsStreamAsync(ct);
            using var doc = await JsonDocument.ParseAsync(stream, cancellationToken: ct);
            var root = doc.RootElement;
            if (root.ValueKind != JsonValueKind.Object)
                return (PostalCodeLookupOutcome.Unavailable, null);

            if (root.TryGetProperty("erro", out _))
            {
                cache.Set<PostalCodeLookupDto?>(key, null, NotFoundCacheDuration);
                return (PostalCodeLookupOutcome.NotFound, null);
            }

            var address = new PostalCodeLookupDto
            {
                PostalCode = postalCode,
                Street = Text(root, "logradouro", UserAddress.StreetMax),
                District = Text(root, "bairro", UserAddress.DistrictMax),
                City = Text(root, "localidade", UserAddress.CityMax),
                State = UserAddress.NormalizeState(Text(root, "uf", 2)),
            };
            cache.Set<PostalCodeLookupDto?>(key, address, FoundCacheDuration);
            return (PostalCodeLookupOutcome.Found, address);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException)
        {
            if (ct.IsCancellationRequested) throw;
            logger.LogWarning("Consulta de CEP indisponível ({ErrorType})", ex.GetType().Name);
            return (PostalCodeLookupOutcome.Unavailable, null);
        }
    }

    private static string? Text(JsonElement root, string name, int max)
    {
        if (!root.TryGetProperty(name, out var value) || value.ValueKind != JsonValueKind.String) return null;
        var text = value.GetString()?.Trim();
        if (string.IsNullOrEmpty(text) || text.Any(char.IsControl)) return null;
        return text.Length > max ? text[..max].TrimEnd() : text;
    }
}
