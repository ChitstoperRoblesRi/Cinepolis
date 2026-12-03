using Cinepolis.Application;
using Dapper;

namespace Cinepolis.Infrastructure;

/// <summary>Lee banners promocionales y el catálogo de películas por estrenarse. Solo consultas.</summary>
public sealed class ContenidoRepository(IDbConnectionFactory factory) : IContenidoRepository
{
    /// <summary>Banners activos y vigentes hoy (hora de México), generales o de alguno de los complejos.</summary>
    public async Task<IReadOnlyList<BannerDto>> BannersAsync(IReadOnlyList<int> complejos, CancellationToken token)
    {
        const string sql = """
            SELECT b.banner_id, b.titulo, b.imagen_url, b.url_destino, b.fecha_inicio, b.fecha_fin
            FROM public.banner_promo b
            WHERE b.activo
              AND b.fecha_inicio <= (now() AT TIME ZONE 'America/Mexico_City')::date
              AND (b.fecha_fin IS NULL OR b.fecha_fin >= (now() AT TIME ZONE 'America/Mexico_City')::date)
              AND (b.aplica_todos OR EXISTS (SELECT 1 FROM public.banner_promo_complejo c
                  WHERE c.banner_id = b.banner_id AND c.complejo_id = ANY(@Complejos)))
            ORDER BY b.fecha_inicio DESC, b.banner_id
            """;
        await using var db = await factory.OpenAsync(token);
        var filas = await db.QueryAsync<BannerDto>(new CommandDefinition(sql, new { Complejos = complejos.ToArray() }, cancellationToken: token));
        return filas.AsList();
    }

    /// <summary>
    /// Películas que nunca han tenido funciones (con cartel), las de preventa y las que tienen su primera función
    /// después de mañana. Sin fecha de estreno en la base, las primeras no se pueden separar de un catálogo viejo.
    /// </summary>
    public async Task<IReadOnlyList<ProximoEstrenoDto>> ProximosEstrenosAsync(CancellationToken token)
    {
        const string sql = """
            WITH futuras AS (
                SELECT f.pelicula_id, min(f.fecha_funcion) AS primera, bool_or(f.es_preventa) AS preventa
                FROM public.funcion f
                WHERE f.activa AND f.fecha_funcion + f.hora_inicio > LOCALTIMESTAMP
                GROUP BY f.pelicula_id
            )
            SELECT p.pelicula_id, p.titulo, p.clasificacion, p.genero, p.duracion_min, p.sinopsis, p.categoria,
                p.es_especial, p.poster_url, p.banner_url, p.trailer_url, fu.primera AS primera_funcion,
                coalesce(fu.preventa, false) OR p.categoria = @Preventa AS preventa
            FROM public.pelicula p
            LEFT JOIN futuras fu USING (pelicula_id)
            WHERE (fu.pelicula_id IS NULL AND p.poster_url IS NOT NULL
                    AND NOT EXISTS (SELECT 1 FROM public.funcion h WHERE h.pelicula_id = p.pelicula_id))
               OR fu.primera > CURRENT_DATE + 1
               OR (fu.pelicula_id IS NOT NULL AND (fu.preventa OR p.categoria = @Preventa))
            """;
        await using var db = await factory.OpenAsync(token);
        var filas = await db.QueryAsync<ProximoEstrenoDto>(new CommandDefinition(sql, new { Preventa = "Preventa" }, cancellationToken: token));
        return filas.AsList();
    }
}
