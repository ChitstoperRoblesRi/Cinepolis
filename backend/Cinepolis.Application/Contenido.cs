namespace Cinepolis.Application;

/// <summary>Banner promocional vigente para el carrusel del inicio (tabla banner_promo).</summary>
public sealed record BannerDto(int BannerId, string Titulo, string ImagenUrl, string UrlDestino, DateOnly FechaInicio, DateOnly? FechaFin);

/// <summary>
/// Película por estrenarse o del catálogo sin funciones, para la página «Próximamente». <c>PrimeraFuncion</c> es la
/// fecha de la primera función programada; es null si la película aún no tiene funciones (la base no guarda la fecha de estreno).
/// </summary>
public sealed record ProximoEstrenoDto(int PeliculaId, string Titulo, string Clasificacion, string Genero, int DuracionMin,
    string Sinopsis, string Categoria, bool EsEspecial, string? PosterUrl, string? BannerUrl, string? TrailerUrl,
    DateOnly? PrimeraFuncion, bool Preventa);

/// <summary>
/// Promoción vigente (tabla promocion), dada de alta en gestión. <c>NivelClub</c> es el nombre del nivel del Club al que
/// está dirigida (null si es para todos); <c>AplicaTodos</c>, si aplica en todos los cines.
/// </summary>
public sealed record PromocionDto(int PromocionId, string NombrePromocion, string TipoPromocion, string? Descripcion,
    string? Restricciones, DateOnly FechaInicioVigencia, DateOnly? FechaFinVigencia, string? NivelClub, bool AplicaTodos,
    bool AplicaEnLinea = true, bool RequiereFolio = false);

/// <summary>Lectura de contenido editorial y del catálogo de películas por estrenarse.</summary>
public interface IContenidoRepository
{
    /// <summary>Banners activos y vigentes hoy, generales o de alguno de los complejos indicados.</summary>
    Task<IReadOnlyList<BannerDto>> BannersAsync(IReadOnlyList<int> complejos, CancellationToken token);

    /// <summary>Películas sin funciones todavía, en preventa o con su primera función después de mañana.</summary>
    Task<IReadOnlyList<ProximoEstrenoDto>> ProximosEstrenosAsync(CancellationToken token);

    /// <summary>Promociones vigentes hoy, generales o de alguno de los complejos indicados.</summary>
    Task<IReadOnlyList<PromocionDto>> PromocionesAsync(IReadOnlyList<int> complejos, CancellationToken token);
}

/// <summary>Consulta banners y próximos estrenos.</summary>
public sealed class ConsultarContenido(IContenidoRepository repository)
{
    /// <summary>Banners vigentes; sin complejos, solo los que aplican a todos.</summary>
    public Task<IReadOnlyList<BannerDto>> BannersAsync(IReadOnlyList<int> complejos, CancellationToken token) =>
        repository.BannersAsync(complejos.Distinct().ToArray(), token);

    /// <summary>Promociones vigentes; sin complejos, solo las que aplican a todos.</summary>
    public Task<IReadOnlyList<PromocionDto>> PromocionesAsync(IReadOnlyList<int> complejos, CancellationToken token) =>
        repository.PromocionesAsync(complejos.Distinct().ToArray(), token);

    /// <summary>
    /// Próximos estrenos de todo el catálogo, sin repetir títulos (la base tiene algunas películas cargadas dos veces):
    /// se conserva la que tiene funciones o, si ninguna, la más reciente.
    /// </summary>
    public async Task<IReadOnlyList<ProximoEstrenoDto>> ProximosEstrenosAsync(CancellationToken token)
    {
        var lista = await repository.ProximosEstrenosAsync(token);
        return lista
            .GroupBy(p => p.Titulo.Trim().ToLowerInvariant())
            .Select(g => g.OrderByDescending(p => p.PrimeraFuncion.HasValue).ThenByDescending(p => p.PeliculaId).First())
            .OrderBy(p => p.PrimeraFuncion ?? DateOnly.MaxValue)
            .ThenByDescending(p => p.PeliculaId)
            .ToArray();
    }
}
