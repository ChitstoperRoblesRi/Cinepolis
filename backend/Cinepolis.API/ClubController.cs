using Cinepolis.Application;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Cinepolis.API;

/// <summary>Expone las operaciones HTTP de club.</summary>
[Authorize, ApiController, Route("api/v1/club")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class ClubController(ConsultarClub club, IUnitOfWork unidad, CanjeClub canjes) : ControllerBase
{
    [HttpGet("beneficios/cupos/{funcionId:int:min(1)}")]
    public async Task<ActionResult<IReadOnlyList<CupoClub>>> Cupos(int funcionId, CancellationToken token)
    {
        if (!int.TryParse(User.FindFirst("sub")?.Value, out var id)) return Unauthorized();
        return Ok(await unidad.EjecutarAsync(tx => canjes.ConsultarAsync(tx, id, funcionId), token));
    }
    /// <summary>Consulta las condiciones de los beneficios exclusivos del socio según su nivel y la fecha.</summary>
    [HttpGet("beneficios")]
    public async Task<ActionResult<IReadOnlyList<BeneficioClub>>> Beneficios(CancellationToken token)
    {
        if (!int.TryParse(User.FindFirst("sub")?.Value, out var id)) return Unauthorized();
        var perfil = await club.PerfilAsync(id, token);
        if (perfil is null) return NotFound();
        var hoy = TimeZoneInfo.ConvertTimeBySystemTimeZoneId(DateTimeOffset.UtcNow, "America/Mexico_City");
        return Ok(BeneficiosClub.Consultar(perfil, DateOnly.FromDateTime(hoy.Date)));
    }
    /// <summary>Recupera el historial de compras del socio autenticado.</summary>
    [HttpGet("compras")]
    public async Task<ActionResult<IEnumerable<CompraClub>>> Compras(CancellationToken token)
    {
        if (!int.TryParse(User.FindFirst("sub")?.Value, out var socioId)) return Unauthorized();
        return Ok(await club.ComprasAsync(socioId, token));
    }

    /// <summary>Recupera los datos y beneficios de la cuenta del socio.</summary>
    [HttpGet("perfil")]
    public async Task<ActionResult<PerfilClub>> Perfil(CancellationToken token)
    {
        if (!int.TryParse(User.FindFirst("sub")?.Value, out var socioId)) return Unauthorized();
        var perfil = await club.PerfilAsync(socioId, token);
        return perfil is null ? NotFound() : Ok(perfil);
    }
}
