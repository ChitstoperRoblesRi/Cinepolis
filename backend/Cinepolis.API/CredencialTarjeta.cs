using System.Security.Cryptography;
using System.Text;
using Cinepolis.Application;
using Microsoft.AspNetCore.DataProtection;

namespace Cinepolis.API;

/// <summary>
/// Tarjeta Mastercard de una promoción (simulación). El número completo solo se usa para validarlo: se reduce a su
/// terminación y a una huella HMAC-SHA256 (clave <c>Promociones:ClaveTarjetaBase64</c>, al menos 32 bytes) y se entrega
/// una credencial cifrada que vence en 30 minutos. El número nunca se guarda, ni en la base ni en los registros.
/// </summary>
public sealed class CredencialTarjeta
{
    private readonly ITimeLimitedDataProtector protector;
    private readonly byte[] clave;

    public CredencialTarjeta(IDataProtectionProvider provider, IConfiguration config, IHostEnvironment environment)
    {
        protector = provider.CreateProtector("Cinepolis.TarjetaPromocion.v1").ToTimeLimitedDataProtector();
        var secreto = config["Promociones:ClaveTarjetaBase64"];
        // En desarrollo, sin clave configurada, una fija: el cupo por tarjeta sigue contando al reiniciar la API.
        clave = string.IsNullOrWhiteSpace(secreto) && environment.IsDevelopment()
            ? SHA256.HashData(Encoding.UTF8.GetBytes("Cinepolis.TarjetaPromocion.desarrollo"))
            : Convert.FromBase64String(secreto ?? throw new InvalidOperationException("Configura Promociones:ClaveTarjetaBase64."));
        if (clave.Length < 32) throw new InvalidOperationException("La clave de las tarjetas requiere al menos 32 bytes.");
    }

    /// <summary>Credencial de una tarjeta ya validada con <see cref="ValidadorTarjeta"/>.</summary>
    public (string Credencial, string Ultimos4) Emitir(string numero)
    {
        var digitos = ValidadorTarjeta.Limpiar(numero);
        var huella = Convert.ToHexString(HMACSHA256.HashData(clave, Encoding.ASCII.GetBytes(digitos)));
        var ultimos = digitos[^4..];
        return (protector.Protect($"{ultimos}|{huella}", TimeSpan.FromMinutes(30)), ultimos);
    }

    /// <summary>La tarjeta de una credencial vigente; si no lo es, <see cref="CryptographicException"/>.</summary>
    public TarjetaPromocion Abrir(string credencial)
    {
        var partes = protector.Unprotect(credencial).Split('|');
        if (partes.Length != 2) throw new CryptographicException("Credencial de tarjeta inválida.");
        return new TarjetaPromocion(partes[0], partes[1]);
    }
}
