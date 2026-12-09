using Cinepolis.Application;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using System.Net;
using System.Net.Mail;

namespace Cinepolis.Infrastructure;

public sealed class ConfiguracionCorreoClub
{
    public string? Host { get; set; }
    public int Puerto { get; set; } = 587;
    public bool Tls { get; set; } = true;
    public string? De { get; set; }
    public string? Usuario { get; set; }
    public string? Clave { get; set; }
}

/// <summary>Entrega el código de verificación al correo del socio.</summary>
public sealed partial class CorreoOtp(IOptions<ConfiguracionCorreoClub> opciones, ILogger<CorreoOtp> logger) : ICorreoOtp
{
    private readonly ConfiguracionCorreoClub config = opciones.Value;

    public void ComprobarConfiguracion()
    {
        var campos = new List<string>();
        if (string.IsNullOrWhiteSpace(config.Host)) campos.Add("Smtp:Host");
        if (config.Puerto is < 1 or > 65535) campos.Add("Smtp:Puerto");
        if (!MailAddress.TryCreate(config.De, out _)) campos.Add("Smtp:De");
        var tieneUsuario = !string.IsNullOrWhiteSpace(config.Usuario);
        var tieneClave = !string.IsNullOrWhiteSpace(config.Clave);
        if (tieneUsuario != tieneClave) campos.Add(tieneUsuario ? "Smtp:Clave" : "Smtp:Usuario");
        if (campos.Count == 0) return;

        RegistrarConfiguracionIncompleta(logger, string.Join(", ", campos));
        throw new CorreoOtpNoDisponible("El envío de códigos Club no está disponible.");
    }

    public async Task EnviarAsync(string correo, string codigo, CancellationToken token)
    {
        ComprobarConfiguracion();
        using var smtp = new SmtpClient(config.Host!, config.Puerto) { EnableSsl = config.Tls };
        if (!string.IsNullOrWhiteSpace(config.Usuario))
            smtp.Credentials = new NetworkCredential(config.Usuario, config.Clave);
        using var mensaje = new MailMessage(new MailAddress(config.De!), new MailAddress(correo))
        {
            Subject = "Código de acceso a Club Cinépolis",
            Body = $"Tu código es {codigo}. Vence en cinco minutos."
        };
        using var plazo = CancellationTokenSource.CreateLinkedTokenSource(token);
        plazo.CancelAfter(TimeSpan.FromSeconds(20));
        try
        {
            await smtp.SendMailAsync(mensaje, plazo.Token);
        }
        catch (SmtpException error)
        {
            token.ThrowIfCancellationRequested();
            RegistrarRechazo(logger, error.StatusCode);
            throw new CorreoOtpNoDisponible("No se pudo enviar el código al correo. Intenta de nuevo.");
        }
        catch (OperationCanceledException) when (!token.IsCancellationRequested)
        {
            RegistrarTimeout(logger);
            throw new CorreoOtpNoDisponible("El envío del código tardó demasiado. Intenta de nuevo.");
        }
    }

    [LoggerMessage(EventId = 1, Level = LogLevel.Warning, Message = "SMTP rechazó el envío del código Club con estado {Estado}.")]
    private static partial void RegistrarRechazo(ILogger logger, SmtpStatusCode estado);

    [LoggerMessage(EventId = 2, Level = LogLevel.Warning, Message = "SMTP agotó el plazo de envío del código Club.")]
    private static partial void RegistrarTimeout(ILogger logger);

    [LoggerMessage(EventId = 3, Level = LogLevel.Warning, Message = "Falta configurar o corregir el correo de Club. Revisa {ClavesConfiguracion}.")]
    private static partial void RegistrarConfiguracionIncompleta(ILogger logger, string clavesConfiguracion);
}
