using System.Text.RegularExpressions;

namespace Cinepolis.Application;

/// <summary>Normaliza las selecciones con las opciones registradas en el catálogo del complejo.</summary>
internal static class ReglasCatalogoDulceria
{
    private static readonly Regex NumeroDeSeleccion = new(@"\s(\d+)\s*$");

    public static ReglaDto[] Consolidar(ProductoDto producto, ReglaDto[] reglas)
    {
        var vigentes = new List<ReglaDto>();
        foreach (var regla in reglas)
        {
            var indice = vigentes.FindIndex(otra => MismaSeleccion(otra, regla));
            if (indice < 0) vigentes.Add(regla);
            else if (Prioridad(regla).CompareTo(Prioridad(vigentes[indice])) > 0) vigentes[indice] = regla;
        }
        return producto.CodigoCatalogo == "18972" || producto.CodigoCatalogo == "23284" &&
            vigentes.Any(r => r.TipoModificador == "size" && r.Opciones.Any(o => o.CodigoCatalogo == "18972"))
            ? OrganizarSaboresIcee(vigentes) : vigentes.ToArray();
    }

    private static ReglaDto[] OrganizarSaboresIcee(List<ReglaDto> reglas)
    {
        var sabores = reglas.Where(r => r.TipoModificador == "flavor").ToArray();
        if (sabores.Length == 0) return reglas.ToArray();

        var mitades = sabores.Where(r => Mitad(r) != 0 && r.Opciones.Any(o => o.Disponible)).ToArray();
        if (mitades.Select(Mitad).Distinct().Count() == 2)
            return reglas.Where(r => r.TipoModificador != "flavor" || mitades.Contains(r)).ToArray();

        // Algunos catálogos solo ofrecen una de las dos reglas históricas. Sus sabores forman una sola selección.
        var sabor = sabores.OrderByDescending(r => Prioridad(r).Utilizable)
            .ThenByDescending(r => r.Opciones.Count(o => o.Disponible)).ThenByDescending(r => Mitad(r) == 0).First();
        return reglas.Where(r => r.TipoModificador != "flavor" || r == sabor).Select(r => r == sabor
            ? r with { Titulo = "SELECCIONA EL SABOR", Min = Math.Min(1, r.Min), Max = 2, RepartirPorcion = true } : r).ToArray();
    }

    public static ReglaDto[] LimitarPalomitasPorSabores(ProductoDto producto, ReglaDto[] reglas)
    {
        // El identificador de Mantequilla distingue las dos familias de sabores de la misma canasta.
        var sabores = reglas.Where(r => r.TipoModificador == "flavor")
            .SelectMany(r => r.Opciones.Where(o => o.CodigoCatalogo is "16560" or "18448")
                .Select(o => (Regla: r, Tamano: o.CodigoCatalogo == "16560" ? "16514" : "18446"))).ToArray();
        var tamanosConSabores = sabores.Where(s => s.Regla.Opciones.Any(o => o.Disponible)).Select(s => s.Tamano).ToHashSet();
        if (tamanosConSabores.Count == 0) return reglas;

        var incompatibles = sabores.Where(s => !tamanosConSabores.Contains(s.Tamano) && !s.Regla.Opciones.Any(o => o.Disponible)).ToArray();
        if (incompatibles.Length == 0) return reglas;
        var sinSabores = incompatibles.Select(s => s.Tamano).ToHashSet();
        if (producto.CodigoCatalogo == "18115" && sinSabores.SetEquals(["16514"]) && tamanosConSabores.Contains("18446"))
        {
            var jumbo = reglas.Where(r => r.TipoModificador == "size").SelectMany(r => r.Opciones)
                .Where(o => o.CodigoCatalogo == "18446").Select(o => o.OpcionId).ToArray();
            if (jumbo.Length > 0)
                return reglas.Where(r => !incompatibles.Any(s => s.Regla == r)).Select(r => r.TipoModificador switch
                {
                    "flavor" => r with { TamanosAplicables = jumbo },
                    // En Las Américas Veracruz VIP el cambio de Jumbo a Para llevar suma $12 en el total web.
                    "size" when producto.CatalogoId == 26 => r with
                    {
                        Opciones = r.Opciones.Select(o => o is { CodigoCatalogo: "16514", Extra: 13m } ? o with { Extra = 12m } : o).ToArray()
                    },
                    _ => r
                }).ToArray();
        }
        return reglas.Where(r => !incompatibles.Any(s => s.Regla == r)).Select(r => r.TipoModificador == "size"
            ? r with { Opciones = r.Opciones.Where(o => o.CodigoCatalogo is null || !sinSabores.Contains(o.CodigoCatalogo)).ToArray() }
            : r).ToArray();
    }

    private static (bool Utilizable, bool ConStock, int Id) Prioridad(ReglaDto regla)
    {
        var activas = regla.Opciones.Count(o => o.Disponible);
        return (activas >= regla.Min && activas > 0, activas > 0, regla.ReglaId);
    }

    private static bool MismaSeleccion(ReglaDto primera, ReglaDto segunda)
    {
        if (Mitad(primera) != Mitad(segunda) ||
            NumeroDeSeleccion.Match(primera.Titulo).Groups[1].Value != NumeroDeSeleccion.Match(segunda.Titulo).Groups[1].Value)
            return false;

        var primeraActiva = primera.Opciones.Any(o => o.Disponible);
        var segundaActiva = segunda.Opciones.Any(o => o.Disponible);
        if (primera.TipoModificador != segunda.TipoModificador)
        {
            if (primeraActiva == segundaActiva || !primera.Titulo.Contains("sabor", StringComparison.OrdinalIgnoreCase) ||
                !segunda.Titulo.Contains("sabor", StringComparison.OrdinalIgnoreCase)) return false;
            var agotada = primeraActiva ? segunda : primera;
            var vigente = primeraActiva ? primera : segunda;
            if (agotada.TipoModificador != "size" || vigente.TipoModificador != "flavor") return false;
        }
        else if (primera.TipoModificador == "size" && primeraActiva != segundaActiva &&
            primera is { Min: 1, Max: 1 } && segunda is { Min: 1, Max: 1 })
            return true;

        var codigos = primera.Opciones.Select(o => o.CodigoCatalogo).OfType<string>().ToHashSet();
        var otros = segunda.Opciones.Select(o => o.CodigoCatalogo).OfType<string>().ToHashSet();
        var menor = Math.Min(codigos.Count, otros.Count);
        if (menor > 0 && codigos.Count(otros.Contains) * 2 >= menor) return true;
        if (primeraActiva == segundaActiva || primera.TipoModificador != "flavor" || segunda.TipoModificador != "flavor") return false;
        var etiquetas = primera.Opciones.Select(o => EtiquetaComparable(o.Nombre)).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var otrasEtiquetas = segunda.Opciones.Select(o => EtiquetaComparable(o.Nombre)).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var menosEtiquetas = Math.Min(etiquetas.Count, otrasEtiquetas.Count);
        return menosEtiquetas > 0 && etiquetas.Intersect(otrasEtiquetas, StringComparer.OrdinalIgnoreCase).Count() * 2 >= menosEtiquetas;
    }

    private static int Mitad(ReglaDto regla) => regla.Titulo.Contains("primera mitad", StringComparison.OrdinalIgnoreCase) ? 1 :
        regla.Titulo.Contains("segunda mitad", StringComparison.OrdinalIgnoreCase) ? 2 : 0;

    public static OpcionDto[] OrdenarOpciones(OpcionDto[] opciones, bool eleccionPersonalizada) =>
        opciones.OrderByDescending(o => o.Disponible).ThenByDescending(o => o.EsPredeterminada)
            .ThenBy(o => eleccionPersonalizada ? OrdenPersonalizado(o.CodigoCatalogo) : 0).ThenBy(o => o.OpcionId)
            .DistinctBy(o => EtiquetaComparable(o.Nombre), StringComparer.OrdinalIgnoreCase)
            .ToArray();

    private static string EtiquetaComparable(string nombre) => nombre.Replace("®", "").Replace("™", "").Trim();

    private static int OrdenPersonalizado(string? codigo) => codigo switch
    {
        "18670" => 0,
        "19235" or "17866" or "24099" => 1,
        "24955" => 2,
        "14563" => 3,
        "14212" => 4,
        "25484" => 5,
        "1782" => 6,
        "17327" or "21709" or "17329" or "17756" or "23534" or "21710" or "17328" => 7,
        "14564" => 8,
        "21213" => 9,
        "25486" => 10,
        "25485" => 11,
        _ => 12
    };

    public static ReglaDto Ajustar(ProductoDto producto, ReglaDto regla)
    {
        if (regla.TipoModificador == "flavor" && Mitad(regla) != 0 &&
            regla.GrupoTitulo?.Contains("ICEE", StringComparison.OrdinalIgnoreCase) == true)
            return regla with { PorcionFija = 50m };

        if (regla.GrupoTitulo?.Contains("nachos", StringComparison.OrdinalIgnoreCase) != true) return regla;
        if (regla.TipoModificador == "flavor") return regla with { Max = 1, Min = Math.Min(1, regla.Min) };
        if (EsExtraQuesoDeCombo(producto, regla))
            return regla with
            {
                Min = 1,
                Max = 1,
                Opciones = regla.Opciones.Select(o => o with { EsPredeterminada = o.CodigoCatalogo == "14160" }).ToArray()
            };
        return regla;
    }

    public static bool EsExtraQuesoDeCombo(ProductoDto producto, ReglaDto regla) =>
        regla.TipoModificador == "extra" && ComposicionComboDulceria.EsPaquete(producto) &&
        (producto.NombreProducto.Contains("nachos", StringComparison.OrdinalIgnoreCase) ||
            producto.CodigoCatalogo == "18163" && producto.CatalogoId is 23 or 26) &&
        regla.GrupoTitulo?.Contains("nachos", StringComparison.OrdinalIgnoreCase) == true &&
        regla.Opciones.Any(o => o.Disponible && o.CodigoCatalogo == "14160");

    public static IReadOnlyDictionary<int, decimal>? RecargosDoritos(ProductoDto producto, ReglaDto regla,
        OpcionDto opcion, ReglaDto[] reglas, decimal recargo)
    {
        if (regla.TamanosAplicables is not null || opcion.CodigoCatalogo != "14171" || recargo <= 0 || !ComposicionComboDulceria.EsPaquete(producto) ||
            !producto.NombreProducto.Contains("nachos", StringComparison.OrdinalIgnoreCase)) return null;
        var tamanosChicos = reglas.Where(r => r.TipoModificador == "size" && r.GrupoTitulo == regla.GrupoTitulo)
            .SelectMany(r => r.Opciones).Where(o => o.CodigoCatalogo == "14162").ToArray();
        return tamanosChicos.Length > 0 ? tamanosChicos.ToDictionary(t => t.OpcionId, _ => Math.Max(0, recargo - 2m)) : null;
    }
}
