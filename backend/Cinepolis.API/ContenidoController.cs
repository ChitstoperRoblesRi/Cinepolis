using Cinepolis.Application;
using Microsoft.AspNetCore.Mvc;

namespace Cinepolis.API;

/// <summary>Expone contenido editorial público: banners del carrusel del inicio y promociones vigentes.</summary>
[ApiController]
[Route("api/v1/contenido")]
public sealed class ContenidoController(ConsultarContenido servicio) : ControllerBase
{
    /// <summary>Banners vigentes; <c>complejoId</c> es opcional y repetible. Sin complejos, solo los generales.</summary>
    [HttpGet("banners")]
    public Task<IReadOnlyList<BannerDto>> Banners([FromQuery] int[] complejoId, CancellationToken token) =>
        servicio.BannersAsync(complejoId, token);

    /// <summary>Promociones vigentes; <c>complejoId</c> es opcional y repetible. Sin complejos, solo las generales.</summary>
    [HttpGet("promociones")]
    public Task<IReadOnlyList<PromocionDto>> Promociones([FromQuery] int[] complejoId, CancellationToken token) =>
        servicio.PromocionesAsync(complejoId, token);
}
