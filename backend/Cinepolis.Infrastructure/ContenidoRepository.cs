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
    /// Promociones vigentes hoy (hora de México), con la misma regla que los banners: las que aplican a todos y las de
    /// alguno de los complejos indicados (`promocion_complejo`). Primero las que vencen antes.
    /// </summary>
    public async Task<IReadOnlyList<PromocionDto>> PromocionesAsync(IReadOnlyList<int> complejos, CancellationToken token)
    {
        const string sql = """
            SELECT p.promocion_id, p.nombre_promocion, p.tipo_promocion, p.descripcion, p.restricciones,
                p.fecha_inicio_vigencia, p.fecha_fin_vigencia, n.nombre_nivel AS nivel_club, p.aplica_todos,
                -- Sin beneficio es solo informativa: no se puede aplicar al comprar en línea.
                p.aplica_en_linea AND p.tipo_beneficio IS NOT NULL AS aplica_en_linea, p.requiere_folio
            FROM public.promocion p
            LEFT JOIN public.nivel_club n ON n.nivel_id = p.nivel_id
            WHERE p.activo AND p.fecha_inicio_vigencia <= (now() AT TIME ZONE 'America/Mexico_City')::date
              AND (p.fecha_fin_vigencia IS NULL OR p.fecha_fin_vigencia >= (now() AT TIME ZONE 'America/Mexico_City')::date)
              AND (p.aplica_todos OR EXISTS (SELECT 1 FROM public.promocion_complejo c
                  WHERE c.promocion_id = p.promocion_id AND c.complejo_id = ANY(@Complejos)))
            ORDER BY p.fecha_fin_vigencia NULLS LAST, p.promocion_id
            """;
        await using var db = await factory.OpenAsync(token);
        var filas = await db.QueryAsync<PromocionDto>(new CommandDefinition(sql, new { Complejos = complejos.ToArray() }, cancellationToken: token));
        return filas.AsList();
    }

    /// <summary>
    /// Películas que aún no se estrenan: tienen funciones a la venta y la primera de todas (pasadas incluidas) es de un
    /// día futuro. Las que ya tuvieron funciones y siguen en proyección no entran. Las películas sin ninguna función
    /// tampoco: sin fecha de estreno en la base no se pueden separar de un catálogo viejo.
    /// </summary>
    public async Task<IReadOnlyList<ProximoEstrenoDto>> ProximosEstrenosAsync(CancellationToken token)
    {
        const string sql = """
            WITH futuras AS (
                SELECT f.pelicula_id, min(f.fecha_funcion) AS primera, bool_or(f.es_preventa) AS preventa
                FROM public.funcion f
                WHERE f.activa AND f.fecha_funcion + f.hora_inicio > LOCALTIMESTAMP
                GROUP BY f.pelicula_id
            ),
            estreno AS (
                SELECT f.pelicula_id, min(f.fecha_funcion) AS primera
                FROM public.funcion f
                GROUP BY f.pelicula_id
            )
            SELECT p.pelicula_id, p.titulo, p.clasificacion, p.genero, p.duracion_min, p.sinopsis, p.categoria,
                p.es_especial, p.poster_url, p.banner_url, p.trailer_url, fu.primera AS primera_funcion,
                fu.preventa OR p.categoria = @Preventa AS preventa
            FROM public.pelicula p
            JOIN futuras fu USING (pelicula_id)
            JOIN estreno e USING (pelicula_id)
            WHERE e.primera > CURRENT_DATE
            """;
        await using var db = await factory.OpenAsync(token);
        var filas = await db.QueryAsync<ProximoEstrenoDto>(new CommandDefinition(sql, new { Preventa = "Preventa" }, cancellationToken: token));
        return filas.AsList();
    }
}
