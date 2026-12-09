using Cinepolis.Application;
using Microsoft.AspNetCore.Mvc;
using System.Net.Mail;

namespace Cinepolis.API;

/// <summary>Expone las operaciones HTTP de auth.</summary>
[ApiController, Route("api/v1/auth")]
public sealed class AuthController(AccesoClub acceso, TokensClub jwt) : ControllerBase
{
    /// <summary>Solicita el envío de un código de acceso.</summary>
    [HttpPost("codigo")]
    public async Task<IActionResult> Codigo(SolicitarCodigo solicitud, CancellationToken token)
    {
        var correo = solicitud.Correo.Trim();
        if (!MailAddress.TryCreate(correo, out var direccion) || direccion.Address != correo)
        {
            ModelState.AddModelError(nameof(solicitud.Correo), "Escribe una dirección de correo válida.");
            return ValidationProblem(ModelState);
        }
        if (!await acceso.SolicitarCodigoAsync(solicitud, token))
        {
            Response.Headers.RetryAfter = "60";
            return Problem(statusCode: 429, title: "Espera un minuto antes de solicitar otro código.");
        }
        return Accepted();
    }

    /// <summary>Comprueba el código sin usarlo, para validarlo en cuanto se escribe durante el registro.</summary>
    [HttpPost("codigo/verificar")]
    public async Task<ActionResult<CodigoVerificado>> Verificar(Login login, CancellationToken token)
    {
        var resultado = await acceso.VerificarAsync(login, token);
        return resultado.Valido ? Ok(resultado) : Problem(statusCode: 401, title: "Código inválido o vencido.");
    }

    /// <summary>Registra al socio después de verificar su código.</summary>
    [HttpPost("registro")]
    public async Task<ActionResult<RespuestaLogin>> Registrar(Registro registro, CancellationToken token)
    {
        var hoy = DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeBySystemTimeZoneId(
            DateTimeOffset.UtcNow, "America/Mexico_City").Date);
        if (registro.FechaNacimiento > hoy)
        {
            ModelState.AddModelError(nameof(registro.FechaNacimiento), "La fecha no puede ser futura.");
            return ValidationProblem(ModelState);
        }
        if (registro.FechaNacimiento is DateOnly nacimiento && !AccesoClub.CumpleEdadMinima(nacimiento, hoy))
        {
            ModelState.AddModelError(nameof(registro.FechaNacimiento), "Debes tener al menos 18 años para crear una cuenta Club.");
            return ValidationProblem(ModelState);
        }
        return await Acceso(new(registro.Correo, registro.Codigo), registro, token);
    }

    /// <summary>Inicia sesión con correo y código de acceso.</summary>
    [HttpPost("login")]
    public Task<ActionResult<RespuestaLogin>> Iniciar(Login login, CancellationToken token) => Acceso(login, null, token);

    private async Task<ActionResult<RespuestaLogin>> Acceso(Login login, Registro? registro, CancellationToken token)
    {
        var socio = await acceso.AutenticarAsync(login, registro, token);
        return socio.HasValue ? Ok(jwt.Emitir(socio.Value)) : Problem(statusCode: 401, title: "Credenciales inválidas.");
    }
}
