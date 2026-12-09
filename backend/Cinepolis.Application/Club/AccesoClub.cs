using System.Globalization;
using System.Security.Cryptography;

namespace Cinepolis.Application;

/// <summary>Entrega códigos de acceso a sus titulares.</summary>
public interface ICorreoOtp
{
    /// <summary>Comprueba que el transporte esté configurado antes de emitir el código.</summary>
    void ComprobarConfiguracion();

    /// <summary>Envía el código vigente a la dirección indicada.</summary>
    Task EnviarAsync(string correo, string codigo, CancellationToken token);
}

/// <summary>El código no se pudo entregar al titular.</summary>
public sealed class CorreoOtpNoDisponible(string mensaje) : Exception(mensaje);

/// <summary>Coordina la emisión y verificación de códigos para el acceso a Club.</summary>
public sealed class AccesoClub(IAccesoClubRepository club, ICorreoOtp correoOtp)
{
    public static bool CumpleEdadMinima(DateOnly nacimiento, DateOnly hoy) => nacimiento <= hoy.AddYears(-18);

    /// <summary>Emite y entrega el código cuando lo permite el intervalo de reenvío.</summary>
    public async Task<bool> SolicitarCodigoAsync(SolicitarCodigo solicitud, CancellationToken token)
    {
        correoOtp.ComprobarConfiguracion();
        string correo = solicitud.Correo.Trim().ToLowerInvariant();
        string codigo = RandomNumberGenerator.GetInt32(1_000_000).ToString("D6", CultureInfo.InvariantCulture);
        if (await club.CrearCodigoAsync(correo, codigo, token) is not int otpId)
            return false;
        try
        {
            await correoOtp.EnviarAsync(correo, codigo, token);
        }
        catch (Exception error) when (error is CorreoOtpNoDisponible or OperationCanceledException)
        {
            // El intento de envío puede agotar su plazo. La invalidación tiene su propio plazo.
            using var limpieza = new CancellationTokenSource(TimeSpan.FromSeconds(5));
            await club.AnularCodigoAsync(otpId, limpieza.Token);
            throw;
        }
        return true;
    }

    /// <summary>
    /// Comprueba el código al escribirlo, antes de pedir los datos del registro o de la tarjeta física. No lo usa:
    /// el registro lo vuelve a validar y lo da por usado.
    /// </summary>
    public Task<CodigoVerificado> VerificarAsync(Login login, CancellationToken token) => club.VerificarCodigoAsync(login, token);

    /// <summary>Verifica el código y crea la cuenta cuando se solicita el registro.</summary>
    public Task<int?> AutenticarAsync(Login login, Registro? registro, CancellationToken token) =>
        club.AutenticarAsync(login, registro, token);
}
