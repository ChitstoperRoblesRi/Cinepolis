namespace Cinepolis.Application;

/// <summary>Aplica las presentaciones del componente Nachos con las opciones registradas en el mismo catálogo.</summary>
public sealed class ComposicionNachosDulceria(IEnumerable<ProductoDto> productos)
{
    public const string CodigoNachos = "14175";
    public const string CodigoMaxicomboNachos = "15766";

    private readonly ILookup<int?, ProductoDto> plantillas = productos.ToLookup(p => p.CatalogoId);

    internal ReglaDto[] Completar(ProductoDto producto, ReglaDto[] reglas)
    {
        var grupos = reglas.Where(r => r.GrupoTitulo?.Contains("nachos", StringComparison.OrdinalIgnoreCase) == true)
            .GroupBy(r => r.GrupoTitulo).ToArray();
        // Estas presentaciones tienen una sola unidad de nachos y comparten sus variantes en la web.
        if (grupos.Length != 1 || producto.CodigoCatalogo is not ("14250" or "14306" or "16895" or "18163")) return reglas;

        var grupo = grupos[0];
        var catalogoLocal = plantillas[producto.CatalogoId];
        var resultado = reglas.ToList();
        var tamano = grupo.FirstOrDefault(r => r.TipoModificador == "size");
        var chicos = tamano?.Opciones.FirstOrDefault(o => o.CodigoCatalogo == "14162");
        var grandes = tamano?.Opciones.FirstOrDefault(o => o.CodigoCatalogo == "14175");
        var sabor = grupo.FirstOrDefault(r => r.TipoModificador == "flavor" && r.Opciones.Any(o => o.CodigoCatalogo == "14172"));
        if (chicos is not null && grandes is not null && sabor is not null)
        {
            var saboresChicos = catalogoLocal.Where(p => p.CodigoCatalogo == CodigoMaxicomboNachos)
                .SelectMany(p => ComposicionComboDulceria.Organizar(p))
                .FirstOrDefault(r => r.TipoModificador == "flavor" && r.Opciones.Any(o => o.CodigoCatalogo == "14155" && o.Disponible));
            if (saboresChicos is not null)
            {
                var posicion = resultado.IndexOf(sabor);
                resultado[posicion] = sabor with { TamanosAplicables = [grandes.OpcionId] };
                resultado.Insert(posicion + 1, saboresChicos with
                {
                    GrupoTitulo = grupo.Key,
                    TamanosAplicables = [chicos.OpcionId]
                });
            }
        }

        var extras = grupo.FirstOrDefault(r => r.TipoModificador == "extra");
        var extrasLocales = catalogoLocal.Where(p => p.CodigoCatalogo == CodigoNachos).SelectMany(p => p.Reglas)
            .FirstOrDefault(r => r.TipoModificador == "extra" && r.Opciones.Any(o => o.CodigoCatalogo == "14160"));
        if (extrasLocales is null) return resultado.ToArray();

        if (extras is null && producto.CodigoCatalogo == "18163" && producto.CatalogoId is 23 or 26 && tamano is not null)
        {
            var ultimaRegla = grupo.Last();
            resultado.Insert(resultado.IndexOf(ultimaRegla) + 1, extrasLocales with { GrupoTitulo = grupo.Key });
        }
        else if (extras is not null && !extras.Opciones.Any(o => o.CodigoCatalogo == "20877"))
        {
            var sinExtra = extrasLocales.Opciones.FirstOrDefault(o => o.CodigoCatalogo == "20877" && o.Disponible);
            if (sinExtra is not null) resultado[resultado.IndexOf(extras)] = extras with
                { Opciones = [..extras.Opciones, sinExtra with { Extra = 0m, EsPredeterminada = false }] };
        }

        return resultado.ToArray();
    }
}
