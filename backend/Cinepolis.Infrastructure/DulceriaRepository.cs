using Cinepolis.Application;
using Dapper;
using System.Data.Common;

namespace Cinepolis.Infrastructure;

/// <summary>Lee el catálogo regional con las reglas y disponibilidades del prototipo.</summary>
public sealed class DulceriaRepository(IDbConnectionFactory factory, CalculadoraPrecioDulceriaContext calculadora,
    DisponibilidadDulceriaWeb? web = null) : IDulceriaCatalogoRepository
{
    private sealed record Fila(int ProductoId, int CategoriaId, string NombreProducto, string Estructura, string CodigoProducto,
        string? Descripcion, string? ImagenUrl, int? CatalogoId, decimal? Precio, int? ReglaId, string? TituloRegla,
        int? MinItems, int? MaxItems, string? GrupoTitulo, int? GrupoOrden, string? TipoModificador, int? OpcionId,
        string? CodigoCatalogo, string? NombreOpcion, decimal PrecioAdicional, string? OpcionImagenUrl, bool EsDefault,
        bool ProductoDisponible, bool OpcionDisponible);

    internal async Task<ProductoDto[]> LeerProductos(DbConnection db, int? complejoId, int[]? ids,
        DbTransaction? tx, CancellationToken token, int? catalogoId = null)
    {
        const string sql = """
            WITH surtido AS (
                SELECT DISTINCT ON (d.producto_id) d.producto_id, d.catalogo_id, d.precio_actual, d.disponibilidad
                FROM public.detalle_catalogo d JOIN public.catalogo_complejo cc USING (catalogo_id)
                WHERE cc.complejo_id = @ComplejoId
                  AND (@CatalogoId::int IS NULL OR d.catalogo_id = @CatalogoId)
                  AND (@Ids::int[] IS NULL OR d.producto_id = ANY(@Ids) OR EXISTS (
                      SELECT 1 FROM public.producto_dulceria plantilla
                      WHERE plantilla.producto_id = d.producto_id AND plantilla.api_id = ANY(@Plantillas)
                  ))
                ORDER BY d.producto_id, d.disponibilidad DESC, d.catalogo_id
            )
            SELECT p.producto_id, p.categoria_id, p.nombre_producto, p.estructura, p.api_id AS codigo_producto, p.descripcion, p.imagen_url,
                s.catalogo_id, s.precio_actual AS precio, r.regla_id, r.titulo_regla, r.min_items, r.max_items,
                r.grupo_titulo, r.grupo_orden, r.tipo_modificador, r.opcion_id, r.api_id_opcion AS codigo_catalogo, r.nombre_opcion,
                coalesce(CASE WHEN s.precio_actual > 0 THEN r.precio_extra ELSE r.precio_adicional END, 0) AS precio_adicional,
                r.opcion_imagen_url, coalesce(r.es_default, false) AS es_default,
                coalesce(s.disponibilidad, false) AND (r.regla_id IS NOT NULL OR NOT EXISTS (
                    SELECT 1 FROM public.modificador_regla propia WHERE propia.producto_id = p.producto_id
                )) AS producto_disponible,
                coalesce(r.activo, false) AS opcion_disponible
            FROM public.producto_dulceria p
            LEFT JOIN surtido s USING (producto_id)
            LEFT JOIN LATERAL (
                SELECT mr.regla_id, mr.titulo_regla, mr.min_items, mr.max_items, mr.grupo_titulo, mr.grupo_orden,
                    mr.tipo_modificador, o.opcion_id, o.api_id_opcion, o.nombre_opcion, o.precio_adicional, o.imagen_url AS opcion_imagen_url,
                    o.es_default, m.precio_extra, m.activo
                FROM public.modificador_regla mr
                LEFT JOIN public.modificador_opcion o USING (regla_id)
                LEFT JOIN public.disponibilidad_modificador m ON m.opcion_id = o.opcion_id AND m.catalogo_id = s.catalogo_id
                WHERE mr.producto_id = p.producto_id AND s.catalogo_id IS NOT NULL
                  AND (o.opcion_id IS NULL OR m.opcion_id IS NOT NULL)
            ) r ON true
            WHERE (@ComplejoId::int IS NULL OR s.catalogo_id IS NOT NULL)
              AND (@Ids::int[] IS NULL OR p.producto_id = ANY(@Ids) OR p.api_id = ANY(@Plantillas))
            ORDER BY p.categoria_id, p.producto_id, r.grupo_orden, r.regla_id, r.precio_extra DESC, r.opcion_id
            """;
        var filas = await db.QueryAsync<Fila>(new CommandDefinition(sql,
            new { complejoId, ids, catalogoId, Plantillas = new[] { ComposicionNachosDulceria.CodigoNachos, ComposicionNachosDulceria.CodigoMaxicomboNachos } },
            tx, cancellationToken: token));

        var productos = filas.GroupBy(f => f.ProductoId).Select(ConstruirProducto).ToArray();
        var nachos = new ComposicionNachosDulceria(productos.Where(p => p.CodigoCatalogo is
            ComposicionNachosDulceria.CodigoNachos or ComposicionNachosDulceria.CodigoMaxicomboNachos));
        return productos.Where(p => (ids is null || ids.Contains(p.ProductoId)) &&
                (complejoId is not int cine || web?.Permite(cine, p.ProductoId) != false))
            .Select(p => calculadora.Proyectar(p, nachos)).ToArray();
    }

    private static ProductoDto ConstruirProducto(IGrouping<int, Fila> filas)
    {
        var primera = filas.First();
        var reglas = filas.Where(f => f.ReglaId.HasValue).GroupBy(f => f.ReglaId!.Value).Select(grupo =>
        {
            var regla = grupo.First();
            var opciones = grupo.Where(f => f.OpcionId.HasValue)
                .Select(o => new OpcionDto(o.OpcionId!.Value, o.NombreOpcion!, o.PrecioAdicional, null,
                    o.OpcionImagenUrl ?? "", Disponible: o.OpcionDisponible, EsPredeterminada: o.EsDefault,
                    CodigoCatalogo: o.CodigoCatalogo)).ToArray();
            return new ReglaDto(grupo.Key, regla.TituloRegla!, regla.MinItems!.Value, regla.MaxItems!.Value,
                opciones, regla.GrupoTitulo, regla.TipoModificador!, OrdenGrupo: regla.GrupoOrden ?? 0);
        }).ToArray();

        return new ProductoDto(primera.ProductoId, primera.CategoriaId, primera.NombreProducto,
            primera.Estructura, primera.Descripcion, primera.ImagenUrl, primera.CatalogoId, primera.Precio,
            reglas, primera.ProductoDisponible, primera.CodigoProducto);
    }

    /// <inheritdoc/>
    public async Task<(IReadOnlyList<CategoriaDto> Categorias, IReadOnlyList<ProductoDto> Productos)> CatalogoAsync(int? complejoId, CancellationToken token)
    {
        await using var db = await factory.OpenAsync(token);
        var categorias = await db.QueryAsync<CategoriaDto>(new CommandDefinition(
            "SELECT categoria_id, nombre_categoria FROM public.categoria_dulceria ORDER BY categoria_id", cancellationToken: token));
        return (categorias.AsList(), await LeerProductos(db, complejoId, null, null, token));
    }
}
