using System.Net;
using System.Net.Sockets;

namespace ControlFinance.API.Services;

// Origem de rede usada pelos limites por IP (autenticação e fila da Polp). IPv6 agrupado por /64, o bloco que um
// provedor entrega a um só assinante: por endereço, quem tem um /64 trocaria de IP a cada tentativa. IPv4 (inclusive
// mapeado em IPv6) fica por endereço, para não juntar vizinhos de rede. O resultado só alimenta um HMAC; nunca é
// gravado. Deve receber o IP já resolvido pelo UseForwardedHeaders (só proxies confiáveis).
public static class NetworkSource
{
    public static string Normalize(IPAddress address)
    {
        if (address.IsIPv4MappedToIPv6) address = address.MapToIPv4();
        if (address.AddressFamily != AddressFamily.InterNetworkV6) return address.ToString();
        var bytes = address.GetAddressBytes();
        Array.Clear(bytes, 8, 8);
        return new IPAddress(bytes) + "/64";
    }

    public static string Normalize(string? address) =>
        IPAddress.TryParse(address, out var parsed) ? Normalize(parsed) : address ?? "unknown";
}
