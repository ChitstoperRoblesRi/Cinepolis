using Cinepolis.Domain;

namespace Cinepolis.Application;

public interface ICotizadorDulceria
{
    decimal Calcular(ProductoDto producto, IReadOnlyList<OpcionDto> seleccion);
}

/// <summary>Proyecta el precio del catálogo al contrato de opciones y lo verifica al comprar.</summary>
public sealed class CalculadoraPrecioDulceriaContext(IEnumerable<IPrecioDulceriaStrategy> estrategias) : ICotizadorDulceria
{
    public ProductoDto Proyectar(ProductoDto producto)
    {
        if (producto.Precio is not decimal precio) return producto;
        var reglas = ComposicionComboDulceria.Organizar(producto);
        var esPaquete = ComposicionComboDulceria.EsPaquete(producto);
        var grupos = reglas.GroupBy(r => r.GrupoTitulo).Count(grupo =>
            grupo.Any(r => r.Opciones.Length == 0 || r.Opciones.Any(o => o.Disponible)));
        var estrategia = estrategias.Single(e => e.Aplica(grupos));
        var predeterminados = reglas.Where(r => !r.SeleccionFija).SelectMany(r => r.Opciones)
            .Where(o => o.Disponible && o.EsPredeterminada).Select(o => o.Extra);
        var precioBase = estrategia.Base(precio, predeterminados);
        var tamanosPalomitas = PresentacionCatalogoDulceria.TamanosPalomitas(reglas);
        var eleccionesIncluidas = reglas
            .Where(r => r.TipoModificador == "size" && r.Opciones.Any(o => o.CodigoCatalogo == "28355"))
            .Select(r => r.GrupoTitulo).ToHashSet();

        return producto with
        {
            Precio = precioBase,
            Reglas = reglas.Select(r =>
            {
                var opcionesDisponibles = r.Opciones.Where(o => o.Disponible).ToArray();
                // En un extra opcional la referencia es no pedirlo, incluso si queda una sola opción.
                var referencia = r is { TipoModificador: "extra", Min: 0 } ? 0m
                    : opcionesDisponibles.Select(o => o.Extra).DefaultIfEmpty().Min();
                if (grupos > 1 && precio > 0m && r is { TipoModificador: "size", Min: 1, Max: 1 })
                {
                    // La portada del combo ya incluye su tamaño predeterminado; un tamaño menor puede descontar.
                    var tamanosBase = opcionesDisponibles.Where(o => o.EsPredeterminada).ToArray();
                    if (tamanosBase.Length == 1) referencia = tamanosBase[0].Extra;
                }
                var regla = r.TipoModificador == "flavor" && tamanosPalomitas[r.GrupoTitulo].FirstOrDefault() is { } tamano
                    ? PresentacionCatalogoDulceria.VincularSabores(r, tamano)
                    : r;
                var eleccionPersonalizada = r.TipoModificador == "flavor" && eleccionesIncluidas.Contains(r.GrupoTitulo);
                var opciones = r.Opciones.Select(o => o with
                {
                    Nombre = PresentacionCatalogoDulceria.Etiqueta(producto, r, o),
                    Extra = Recargo(o)
                }).ToArray();
                if (esPaquete)
                {
                    var nombresDisponibles = opciones.Where(o => o.Disponible).Select(o => o.Nombre.Trim())
                        .ToHashSet(StringComparer.OrdinalIgnoreCase);
                    opciones = opciones.Where(o => o.Disponible || !nombresDisponibles.Contains(o.Nombre.Trim())).ToArray();
                }
                return regla with { Opciones = opciones };

                decimal Recargo(OpcionDto opcion)
                {
                    if (!opcion.Disponible || r.SeleccionFija ||
                        PresentacionCatalogoDulceria.EsAguaIncluida(producto, r, opcion) ||
                        PresentacionCatalogoDulceria.EsBebidaConCervezaIncluida(r, opcion) ||
                        PresentacionCatalogoDulceria.EsVarianteIncluida(producto, r, opcion))
                        return 0m;
                    if (eleccionPersonalizada)
                        return opcion.CodigoCatalogo is "23534" or "23223" ? opcion.Extra : 0m;
                    return estrategia.Diferencial(opcion.Extra, precio, precioBase, referencia);
                }
            }).ToArray()
        };
    }

    public decimal Calcular(ProductoDto producto, IReadOnlyList<OpcionDto> seleccion)
    {
        var ids = seleccion.Select(o => o.OpcionId).ToHashSet();
        return producto.Precio!.Value + producto.Reglas.Sum(regla =>
        {
            var importes = regla.Opciones.Where(o => ids.Contains(o.OpcionId)).Select(o => o.ExtraAplicable(ids));
            return regla.SaboresPalomitas ? importes.DefaultIfEmpty().Max() : importes.Sum();
        });
    }
}
