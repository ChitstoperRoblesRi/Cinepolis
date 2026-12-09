using System.Security.Cryptography;
using Cinepolis.Application;
using Cinepolis.Domain;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Mvc;

namespace Cinepolis.API;

/// <summary>Protege la identidad de la conexión que reserva una butaca.</summary>
public sealed class CredencialReserva(IDataProtectionProvider provider)
{
    private readonly ITimeLimitedDataProtector protector = provider.CreateProtector("Cinepolis.Reserva.v1").ToTimeLimitedDataProtector();
    /// <summary>Emite una credencial temporal para el titular.</summary>
    public string Emitir(string conexion) => protector.Protect(conexion, TimeSpan.FromMinutes(6));
    /// <summary>Recupera la conexión titular de una credencial vigente.</summary>
    public string Abrir(string token) => protector.Unprotect(token);
}

/// <summary>Expone las operaciones HTTP de ordenes.</summary>
[ApiController, Route("api/v1/ordenes")]
public sealed class OrdenesController(ServicioOrdenes ordenes, CredencialReserva reservas, IUnitOfWork unidad,
    CredencialTarjeta tarjetas, OrdenCompraBuilder builder) : ControllerBase
{
    private int? Socio => int.TryParse(User.FindFirst("sub")?.Value, out var id) ? id : null;

    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    [HttpPost("entrega-vip/opciones")]
    public async Task<ActionResult<OpcionesEntregaVip>> ConsultarVip(ConsultaEntregaVip solicitud, CancellationToken token)
    {
        if (Request.Headers.ContainsKey("Authorization") && Socio is null) return Unauthorized();
        if (!FolioCompra.EsValido(solicitud.FolioOrigen)) return NotFound();
        var opciones = await unidad.EjecutarAsync(
            tx => tx.ConsultarVipAsync(solicitud.FolioOrigen, solicitud.ComplejoId, Socio), token);
        return opciones.Butacas.Count == 0 ? NotFound() : Ok(opciones);
    }

    /// <summary>Confirma boletos y dulcería en una venta y devuelve su comprobante.</summary>
    [HttpPost(""), HttpPost("checkout")]
    public async Task<ActionResult<TicketDigital>> Comprar(Checkout compra, CancellationToken token)
    {
        if (Request.Headers.ContainsKey("Authorization") && Socio is null) return Unauthorized();
        if (!compra.Pago.AceptaTerminos)
        {
            ModelState.AddModelError(nameof(PagoCompra.AceptaTerminos), "Acepta los términos para continuar.");
            return ValidationProblem(ModelState);
        }
        if (!ValidadorCheckout.LineasValidas(compra))
        {
            ModelState.AddModelError("lineas", "Revisa las líneas de compra. Para solo dulcería indica el complejo.");
            return ValidationProblem(ModelState);
        }
        Guid? clave = null;
        if (Request.Headers.TryGetValue("Idempotency-Key", out var header))
        {
            if (!Guid.TryParseExact(header.ToString(), "D", out var id) || id == Guid.Empty)
            {
                ModelState.AddModelError("Idempotency-Key", "Se requiere un UUID en formato estándar.");
                return ValidationProblem(ModelState);
            }
            clave = id;
        }
        TarjetaPromocion? tarjeta = null;
        if (compra.TarjetaPromocion is string credencial)
        {
            try { tarjeta = tarjetas.Abrir(credencial); }
            catch (CryptographicException) { return Problem(statusCode: 409, title: "Vuelve a validar tu tarjeta Mastercard: la validación venció."); }
        }
        try { return Ok(await ordenes.ComprarAsync(compra, () => compra.Asientos.Length == 0 ? string.Empty : reservas.Abrir(compra.TokenReserva!), Socio, token, clave, tarjeta)); }
        catch (CryptographicException) { return Problem(statusCode: 403, title: "La credencial de reserva es inválida o ya expiró."); }
    }

    /// <summary>
    /// Promociones que se pueden aplicar a una compra (boletos y dulcería, o solo dulcería): las disponibles, las aplicadas con
    /// su descuento y las bloqueadas con el motivo. Solo lee: la compra vuelve a calcular todo antes de cobrar.
    /// </summary>
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    [HttpPost("promociones")]
    public async Task<ActionResult<CotizacionPromociones>> Promociones(SolicitudPromociones solicitud, CancellationToken token)
    {
        if (Request.Headers.ContainsKey("Authorization") && Socio is null) return Unauthorized();
        TarjetaPromocion? tarjeta = null;
        if (solicitud.TarjetaPromocion is string credencial)
        {
            try { tarjeta = tarjetas.Abrir(credencial); }
            catch (CryptographicException) { tarjeta = null; }
        }
        return Ok(await unidad.EjecutarAsync(tx => PromocionesCompra.CotizarAsync(tx, solicitud, Socio, tarjeta, builder), token));
    }

    /// <summary>
    /// Valida una tarjeta Mastercard para sus promociones (simulación: exige los 16 dígitos). Responde una credencial y la
    /// terminación; el número no se guarda.
    /// </summary>
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    [HttpPost("tarjeta-promocion")]
    public ActionResult<TarjetaValidada> ValidarTarjeta(SolicitudTarjeta solicitud)
    {
        if (ValidadorTarjeta.Error(solicitud.Numero) is string error)
        {
            ModelState.AddModelError("numero", error);
            return ValidationProblem(ModelState);
        }
        var (credencial, ultimos) = tarjetas.Emitir(solicitud.Numero);
        return Ok(new TarjetaValidada(credencial, ultimos, "Mastercard"));
    }

    /// <summary>Lista los folios de las compras del titular.</summary>
    [HttpGet]
    public async Task<IActionResult> MisBoletos(CancellationToken token) => Socio is int id
        ? Ok(await ordenes.FoliosAsync(id, token)) : Unauthorized();

    /// <summary>Recupera el ticket si el titular puede consultarlo.</summary>
    [HttpGet("{folio}")]
    public async Task<ActionResult<TicketDigital>> Consultar(string folio, CancellationToken token)
    {
        if (!FolioCompra.EsValido(folio)) return NotFound();
        var ticket = await ordenes.LeerAsync(folio, Socio, token);
        return ticket is null ? NotFound() : Ok(ticket);
    }
}

public sealed record SolicitudTarjeta([System.ComponentModel.DataAnnotations.Required, System.ComponentModel.DataAnnotations.MaxLength(23)] string Numero);
public sealed record TarjetaValidada(string Credencial, string Ultimos4, string Marca);

public sealed record ConsultaEntregaVip(
    [System.ComponentModel.DataAnnotations.Required, System.ComponentModel.DataAnnotations.MaxLength(100)] string FolioOrigen,
    [System.ComponentModel.DataAnnotations.Range(1, int.MaxValue)] int ComplejoId);
