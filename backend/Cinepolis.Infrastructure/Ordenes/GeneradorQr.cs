using System.Security.Cryptography;
using System.Text;
using Cinepolis.Application;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;

namespace Cinepolis.Infrastructure;

/// <summary>
/// Contenido del QR de una compra: <c>Q2.{folio}.{firma}</c>, con la firma HMAC-SHA256 del folio (clave
/// <c>Qr:ClaveBase64</c>, al menos 32 bytes). Es siempre el mismo para la misma compra (en cualquier consulta, dispositivo
/// o reinicio), a diferencia del formato anterior, que cifraba el folio con DataProtection y cambiaba en cada consulta.
/// Los lectores siguen aceptando ese formato anterior para los comprobantes ya emitidos.
/// </summary>
public sealed class GeneradorQr : IGeneradorQr, ILectorQr
{
    private const string Prefijo = "Q2.";
    /// <summary>Bytes de la firma (128 bits): el QR queda corto y la firma no se puede adivinar.</summary>
    private const int LargoFirma = 16;
    private readonly IDataProtector anterior;
    private readonly byte[] clave;

    public GeneradorQr(IDataProtectionProvider provider, IConfiguration config, IHostEnvironment environment)
    {
        anterior = provider.CreateProtector("Cinepolis.TicketQR.v1");
        var secreto = config["Qr:ClaveBase64"];
        // En desarrollo, sin clave configurada, se usa una fija para que los QR sigan sirviendo al reiniciar la API.
        clave = string.IsNullOrWhiteSpace(secreto) && environment.IsDevelopment()
            ? SHA256.HashData(Encoding.UTF8.GetBytes("Cinepolis.TicketQR.desarrollo"))
            : Convert.FromBase64String(secreto ?? throw new InvalidOperationException("Configura Qr:ClaveBase64."));
        if (clave.Length < 32) throw new InvalidOperationException("La clave del QR requiere al menos 32 bytes.");
    }

    /// <inheritdoc/>
    public string Generar(string folio) => $"{Prefijo}{folio}.{Firmar(folio)}";

    /// <summary>Folio de un QR válido; si no lo es, <see cref="CryptographicException"/>.</summary>
    public string Abrir(string codigo)
    {
        if (!codigo.StartsWith(Prefijo, StringComparison.Ordinal)) return anterior.Unprotect(codigo);
        var separador = codigo.LastIndexOf('.');
        var folio = separador > Prefijo.Length ? codigo[Prefijo.Length..separador] : string.Empty;
        var firma = Encoding.ASCII.GetBytes(codigo[(separador + 1)..]);
        if (folio.Length == 0 || !CryptographicOperations.FixedTimeEquals(firma, Encoding.ASCII.GetBytes(Firmar(folio))))
            throw new CryptographicException("QR inválido.");
        return folio;
    }

    private string Firmar(string folio) =>
        Base64Url(HMACSHA256.HashData(clave, Encoding.UTF8.GetBytes(folio)).AsSpan(0, LargoFirma));

    private static string Base64Url(ReadOnlySpan<byte> bytes) =>
        Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');
}
