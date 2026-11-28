using Cinepolis.Application;
using Microsoft.Extensions.Logging;

namespace Cinepolis.Infrastructure;

/// <summary>
/// Sustituto de <see cref="CorreoOtp"/> solo para el entorno Development cuando no hay SMTP configurado.
/// Escribe el código en el log de la API para poder completar el registro y el login en local.
/// </summary>
public sealed class CorreoOtpDesarrollo(ILogger<CorreoOtpDesarrollo> logger) : ICorreoOtp
{
    /// <summary>Registra el código en el log en lugar de enviarlo por correo.</summary>
    public Task EnviarAsync(string correo, string codigo, CancellationToken token)
    {
        logger.LogWarning("SMTP no configurado (Development). Código OTP para {Correo}: {Codigo}", correo, codigo);
        return Task.CompletedTask;
    }
}
