using Cinepolis.Application;
using Microsoft.AspNetCore.Mvc;

namespace Cinepolis.API;

/// <summary>Expone las operaciones HTTP de peliculas.</summary>
[ApiController]
[Route("api/v1/peliculas")]
public sealed class PeliculasController(ConsultarCartelera servicio, ConsultarContenido contenido) : ControllerBase
{
    /// <summary>Catálogo de próximos estrenos de todos los complejos, como «Próximamente» de cinepolis.com.</summary>
    [HttpGet("proximamente")]
    public Task<IReadOnlyList<ProximoEstrenoDto>> Proximamente(CancellationToken token) => contenido.ProximosEstrenosAsync(token);

    /// <summary>Recupera la ficha de la película solicitada.</summary>
    [HttpGet("{id:int}")]
    [ProducesResponseType<DetallePeliculaDto>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<DetallePeliculaDto>> Detalle(int id, CancellationToken token)
    {
        var pelicula = await servicio.DetalleAsync(id, token);
        return pelicula is null ? Problem(statusCode: 404, title: "Película no encontrada.") : Ok(pelicula);
    }

    /// <summary>Devuelve una versión MP4 compatible con H.264, con soporte de rangos.</summary>
    [HttpGet("{id:int}/trailer-compatible")]
    [ResponseCache(Duration = 300, Location = ResponseCacheLocation.Any)]
    public async Task<IActionResult> Trailer(int id, [FromServices] ConsultarTrailer servicioTrailer, CancellationToken token)
    {
        var video = await servicioTrailer.ObtenerAsync(id, token);
        return video is null ? Problem(statusCode: 404, title: "No hay un tráiler compatible para esta película.")
            : File(video, "video/mp4", enableRangeProcessing: true);
    }
}
