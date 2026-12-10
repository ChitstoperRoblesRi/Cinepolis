using Cinepolis.Domain;
using System.Text.Json.Serialization;

namespace Cinepolis.Application;

/// <summary>Identidad y nombre de una categoría de dulcería.</summary>
public sealed record CategoriaDto(int CategoriaId, string NombreCategoria);
/// <summary>Opción seleccionable, ajuste de precio del catálogo e ícono (modificador_opcion.imagen_url).</summary>
public sealed record OpcionDto(int OpcionId, string Nombre, decimal Extra, decimal? PrecioVariante, string? ImagenUrl = null,
    bool Disponible = true, bool EsPredeterminada = false, IReadOnlyDictionary<int, decimal>? ExtrasPorOpcion = null,
    [property: JsonIgnore] string? CodigoCatalogo = null)
{
    public decimal ExtraAplicable(IReadOnlySet<int> seleccion)
    {
        if (ExtrasPorOpcion is not null)
            foreach (var (id, importe) in ExtrasPorOpcion)
                if (seleccion.Contains(id)) return importe;
        return Extra;
    }
}
/// <summary>Límites de selección y opciones de un componente.</summary>
public sealed record ReglaDto(int ReglaId, string Titulo, int Min, int Max, OpcionDto[] Opciones,
    string? GrupoTitulo, string TipoModificador, int? BloquePalomitas = null,
    IReadOnlyDictionary<int, int>? MaximosPorTamano = null, bool SeleccionFija = false,
    [property: JsonIgnore] int OrdenGrupo = 0, [property: JsonIgnore] bool BebidaConCerveza = false,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] bool RepartirPorcion = false,
    [property: JsonIgnore] decimal? PorcionFija = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int[]? TamanosAplicables = null)
{
    public bool SaboresPalomitas => BloquePalomitas.HasValue && TipoModificador == "flavor";

    public bool Aplica(IReadOnlySet<int> seleccion) => TamanosAplicables is null || TamanosAplicables.Any(seleccion.Contains);
}
/// <summary>Presentación de dulcería y reglas aplicables en su catálogo.</summary>
public sealed record ProductoDto(int ProductoId, int CategoriaId, string NombreProducto, string Estructura,
    string? Descripcion, string? ImagenUrl, int? CatalogoId, decimal? Precio, ReglaDto[] Reglas, bool Disponible = true,
    [property: JsonIgnore] string? CodigoCatalogo = null);
/// <summary>Productos y combos agrupados por categoría.</summary>
public sealed record CategoriaDulceriaDto(int CategoriaId, string NombreCategoria,
    IReadOnlyList<ProductoDto> Productos, IReadOnlyList<ProductoDto> Combos);

/// <summary>Recupera el catálogo regional de productos y combos.</summary>
public interface IDulceriaCatalogoRepository
{
    /// <summary>Recupera categorías y productos para el complejo indicado.</summary>
    Task<(IReadOnlyList<CategoriaDto> Categorias, IReadOnlyList<ProductoDto> Productos)> CatalogoAsync(int? complejoId, CancellationToken token);
}

/// <summary>Recupera el catálogo regional de productos y combos.</summary>
public sealed class ConsultarDulceria(IDulceriaCatalogoRepository repository)
{
    /// <summary>Devuelve los resultados disponibles para los filtros indicados.</summary>
    public async Task<IReadOnlyList<CategoriaDulceriaDto>> ListarAsync(int? complejoId, CancellationToken token)
    {
        var (categorias, productos) = await repository.CatalogoAsync(complejoId, token);
        var porCategoria = productos.ToLookup(p => p.CategoriaId);
        return categorias.GroupBy(c => c.NombreCategoria.Trim(), StringComparer.OrdinalIgnoreCase)
            .Select(g =>
            {
                var cabecera = g.MinBy(c => c.CategoriaId)!;
                var items = g.SelectMany(c => porCategoria[c.CategoriaId])
                    .OrderBy(p => p.ProductoId)
                    .Select(p => p with { CategoriaId = cabecera.CategoriaId })
                    .ToLookup(p => p.Estructura == ProductoDulceriaEstructura.Combo.TextoSql());
                return new CategoriaDulceriaDto(cabecera.CategoriaId, cabecera.NombreCategoria.Trim(),
                    items[false].ToArray(), items[true].ToArray());
            })
            .Where(c => c.Productos.Count + c.Combos.Count > 0).ToArray();
    }
}
