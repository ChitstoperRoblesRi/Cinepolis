using System.ComponentModel.DataAnnotations;
using System.Security.Cryptography;
using System.Text;
using Cinepolis.Application;
using Cinepolis.Domain;
using Microsoft.AspNetCore.Mvc;

namespace Cinepolis.API;

public sealed record SolicitudCanje([Required, MaxLength(2048)] string Qr,
    [Range(1, int.MaxValue)] int? AsientoId);

[ApiController, Route("api/v1/canjes/{complejo:int:min(1)}")]
public sealed class CanjesController(ILectorQr lector, ICanjeComprobante canjes, IConfiguration config) : ControllerBase
{
    [Microsoft.AspNetCore.Authorization.Authorize, HttpPost("refill")]
    public async Task<IActionResult> Refill(int complejo, SolicitudRefill solicitud,
        [FromServices] IRefillClub servicio, [FromServices] PoliticaPago pago, CancellationToken token)
    {
        if (!int.TryParse(User.FindFirst("sub")?.Value, out var socio) || !Autorizado(complejo,"Refill"))
            return Problem(statusCode:401,title:"Se requiere socio y lector de dulcería autorizados.");
        if (!pago.PermitirSimulacion) return Problem(statusCode:409,title:"El cobro simulado no está habilitado.");
        if (!FolioCompra.EsValido(solicitud.FolioOrigen)) return Problem(statusCode:400,title:"Folio inválido.");
        return Ok(await servicio.CanjearAsync(socio,complejo,solicitud,token));
    }

    private bool Autorizado(int complejo, string operacion)
    {
        var clave = config[$"Canjes:Claves:{complejo}:{operacion}"];
        return clave is { Length: >= 32 } && CryptographicOperations.FixedTimeEquals(
            SHA256.HashData(Encoding.UTF8.GetBytes(clave)), SHA256.HashData(Encoding.UTF8.GetBytes(Request.Headers["X-Cine-Key"].ToString())));
    }
    [HttpPost("preparacion")]
    public Task<IActionResult> Preparar(int complejo, SolicitudCanje solicitud, CancellationToken token) =>
        Registrar(complejo, solicitud, OperacionComprobante.Preparar, token);

    [HttpPost("entrega")]
    public Task<IActionResult> Entregar(int complejo, SolicitudCanje solicitud, CancellationToken token) =>
        Registrar(complejo, solicitud, OperacionComprobante.Entregar, token);

    [HttpPost("acceso")]
    public Task<IActionResult> Acceder(int complejo, SolicitudCanje solicitud, CancellationToken token) =>
        Registrar(complejo, solicitud, OperacionComprobante.Acceder, token);

    private async Task<IActionResult> Registrar(int complejo, SolicitudCanje solicitud,
        OperacionComprobante operacion, CancellationToken token)
    {
        if (!Autorizado(complejo,operacion.ToString()))
            return Problem(statusCode: 401, title: "Lector sin autorización para esta operación.");
        if ((operacion == OperacionComprobante.Acceder) != solicitud.AsientoId.HasValue)
        {
            ModelState.AddModelError("asientoId", "Indica el asiento únicamente al registrar la entrada.");
            return ValidationProblem(ModelState);
        }
        string folio;
        try { folio = lector.Abrir(solicitud.Qr); }
        catch (CryptographicException) { return Problem(statusCode: 400, title: "QR inválido."); }
        if (!FolioCompra.EsValido(folio)) return Problem(statusCode: 400, title: "QR inválido.");
        if (!await canjes.RegistrarAsync(folio, complejo, operacion, solicitud.AsientoId, token))
            return Problem(statusCode: 409, title: "El comprobante no permite esta operación o ya fue utilizado.");
        return NoContent();
    }
}
