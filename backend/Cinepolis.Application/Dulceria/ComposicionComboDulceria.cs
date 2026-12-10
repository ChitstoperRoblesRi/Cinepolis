using System.Text.RegularExpressions;
using Cinepolis.Domain;

namespace Cinepolis.Application;

/// <summary>Reconstruye las unidades del combo con las reglas vigentes de su catálogo.</summary>
internal static class ComposicionComboDulceria
{
    internal const string CodigoComboClasico = "15746";
    private static readonly Regex Refresco = new(@"\b(?:refrescos?|ref\s+jumbo)\b", RegexOptions.IgnoreCase);
    private static readonly Regex NumeroDeUnidad = new(@"\s+(\d+)(?:\s+\d+)*$");
    private static readonly Regex MarcaIcee = new(@"\b(?:icee|ice\s+gd)\b", RegexOptions.IgnoreCase);
    private static readonly Regex Hielo = new(@"\bhielos?\b", RegexOptions.IgnoreCase);
    private static readonly Regex BebidaAMedida = new(@"\bbebidas?\s+a\s+elegir\b", RegexOptions.IgnoreCase);
    private static readonly StringComparer Nombres = StringComparer.OrdinalIgnoreCase;

    private enum Familia { Otra, Refresco, RefrescoOCerveza, Palomitas, HotDog, Dulce, Nachos, Crepa, Churros }

    private sealed record Componente(string Titulo, int Orden, Familia Familia, int? Unidad, ReglaDto[] Reglas)
    {
        public bool Activo => Reglas.Any(r => r.Opciones.Any(o => o.Disponible));
        public IEnumerable<string> Presentaciones => Reglas.Where(r => r.TipoModificador == "size")
            .SelectMany(r => r.Opciones).Select(o => o.CodigoCatalogo).OfType<string>();
    }

    public static bool EsPaquete(ProductoDto producto) =>
        producto.Estructura == ProductoDulceriaEstructura.Combo.TextoSql() &&
        (producto.NombreProducto.Contains("combo", StringComparison.OrdinalIgnoreCase) ||
         producto.NombreProducto.Contains(" + ", StringComparison.Ordinal));

    public static ReglaDto[] Organizar(ProductoDto producto)
    {
        var esPaquete = EsPaquete(producto);
        var grupos = producto.Reglas.GroupBy(r => (Titulo: r.GrupoTitulo?.Trim() ?? "", r.OrdenGrupo))
            .Select(g => new Componente(g.Key.Titulo, g.Key.OrdenGrupo, IdentificarFamilia(g.Key.Titulo, g, producto),
                Unidad(g.Key.Titulo), g.ToArray())).ToArray();
        if (producto.CodigoCatalogo == CodigoComboClasico)
        {
            // El Clásico trae una unidad por familia. La disponibilidad puede estar activa en ambas versiones.
            var familiasVigentes = grupos.Where(EsGrupoVigenteDelClasico).Select(g => g.Familia).ToHashSet();
            grupos = grupos.Where(g => !familiasVigentes.Contains(g.Familia) || EsGrupoVigenteDelClasico(g)).ToArray();
        }
        if (esPaquete)
            grupos = grupos.Where(g => !grupos.Any(c => Sustituye(g, c, grupos))).ToArray();
        var activos = grupos.Where(g => g.Activo).ToArray();
        var titulosActivos = activos.Select(g => g.Titulo).ToHashSet(Nombres);
        var visibles = grupos
            .Where(g => !titulosActivos.Contains(g.Titulo + " 1"))
            .Where(g => !esPaquete || g.Activo || !activos.Any(a => EsAlias(g, a)))
            .ToArray();
        var repetidos = visibles.ToLookup(g => g.Titulo, Nombres);
        var nombresBebidas = (esPaquete ? visibles : [])
            .Where(g => g.Familia is Familia.Refresco or Familia.RefrescoOCerveza)
            .GroupBy(g => g.Familia)
            .SelectMany(familia =>
            {
                var nombre = familia.Key == Familia.Refresco ? "Refresco" : "Bebida";
                return familia.Select((grupo, indice) => (grupo, titulo: familia.Count() == 1 ? nombre : $"{nombre} {indice + 1}"));
            }).ToDictionary(g => g.grupo, g => g.titulo);
        return visibles.SelectMany(grupo =>
        {
            var bebidaIncluida = nombresBebidas.TryGetValue(grupo, out var titulo);
            titulo ??= repetidos[grupo.Titulo].Count() > 1 ? $"{grupo.Titulo} ({grupo.Orden})" : grupo.Titulo;
            var origen = ReglasCatalogoDulceria.Consolidar(producto, grupo.Reglas);
            var reglas = bebidaIncluida ? RefrescosIncluidos(origen) : ReglasDelComponente(producto, grupo with { Reglas = origen });
            return reglas.Select(regla => regla with
            {
                GrupoTitulo = string.IsNullOrWhiteSpace(titulo) ? "Personaliza tu producto" : titulo,
                BebidaConCerveza = bebidaIncluida && grupo.Familia == Familia.RefrescoOCerveza
            });
        }).ToArray();
    }

    private static bool EsGrupoVigenteDelClasico(Componente grupo) =>
        grupo.Familia is Familia.Palomitas or Familia.Refresco or Familia.HotDog &&
        grupo.Titulo.StartsWith("Selecciona tu ", StringComparison.OrdinalIgnoreCase);

    private static bool Sustituye(Componente anterior, Componente actual, Componente[] grupos)
    {
        if (anterior == actual || anterior.Activo && !actual.Activo) return false;
        if (Nombres.Equals(actual.Titulo, anterior.Titulo + " 1"))
            return true;
        if (anterior.Familia == Familia.Otra || anterior.Familia != actual.Familia ||
            anterior.Titulo.StartsWith("Selecciona tu ", StringComparison.OrdinalIgnoreCase) ||
            !actual.Titulo.StartsWith("Selecciona tu ", StringComparison.OrdinalIgnoreCase))
            return false;
        if (anterior.Unidad is int unidad && actual.Unidad is int actualUnidad) return unidad == actualUnidad;
        if (anterior.Unidad is null && actual.Unidad is not null)
            return grupos.Any(g => g.Familia == anterior.Familia && g.Titulo.StartsWith(anterior.Titulo + " ", StringComparison.OrdinalIgnoreCase)) ||
                anterior.Orden == actual.Orden;
        return anterior.Orden == actual.Orden;
    }

    private static Familia IdentificarFamilia(string titulo, IEnumerable<ReglaDto> reglas, ProductoDto producto)
    {
        var tamanos = reglas.Where(r => r.TipoModificador == "size").SelectMany(r => r.Opciones).ToArray();
        if (titulo.Contains("palomitas", StringComparison.OrdinalIgnoreCase))
            return Familia.Palomitas;
        if (titulo.Contains("nachos", StringComparison.OrdinalIgnoreCase) &&
            (!titulo.Contains("hot dog", StringComparison.OrdinalIgnoreCase) || tamanos.Any(o => o.CodigoCatalogo is "14162" or "14175")))
            return Familia.Nachos;
        if (titulo.Contains("hot dog", StringComparison.OrdinalIgnoreCase))
            return Familia.HotDog;
        if (titulo.Contains("crepa", StringComparison.OrdinalIgnoreCase))
            return Familia.Crepa;
        if (titulo.Contains("dulce", StringComparison.OrdinalIgnoreCase) || titulo.Contains("snickers", StringComparison.OrdinalIgnoreCase))
            return Familia.Dulce;
        if (tamanos.Any(o => o.CodigoCatalogo is "27838" or "29126"))
            return Familia.Churros;
        if (MarcaIcee.IsMatch(titulo))
            return Familia.Otra;
        if (Refresco.IsMatch(titulo) || (titulo.Contains("bebida", StringComparison.OrdinalIgnoreCase) &&
            !BebidaAMedida.IsMatch(producto.Descripcion ?? "") &&
            tamanos.Any(o => o.CodigoCatalogo is "14086" or "14087" or "14088" or "14089" or "21491" or
                "22262" or "26160" or "26169" or "26442")))
            return titulo.Contains("cerveza", StringComparison.OrdinalIgnoreCase) || tamanos.Any(o => o.CodigoCatalogo == "26442")
                ? Familia.RefrescoOCerveza : Familia.Refresco;
        return Familia.Otra;
    }

    private static int? Unidad(string titulo) =>
        int.TryParse(NumeroDeUnidad.Match(titulo).Groups[1].Value, out var numero) ? numero : null;

    private static bool EsAlias(Componente anterior, Componente actual)
    {
        if (Nombres.Equals(anterior.Titulo, actual.Titulo) || Nombres.Equals(anterior.Titulo, actual.Titulo + " 1"))
            return true;
        if (anterior.Unidad.HasValue && actual.Unidad.HasValue && anterior.Unidad != actual.Unidad)
            return false;
        // Los catálogos reimportados pueden desplazar el orden del grupo sin cambiar la presentación.
        if (anterior.Presentaciones.Intersect(actual.Presentaciones).Any()) return true;
        if (anterior.Familia == Familia.Otra || anterior.Familia != actual.Familia) return false;
        if (anterior.Unidad.HasValue && actual.Unidad.HasValue) return true;
        return anterior.Orden == actual.Orden || (!anterior.Unidad.HasValue && !actual.Unidad.HasValue &&
            (actual.Titulo.StartsWith("Selecciona tu ", StringComparison.OrdinalIgnoreCase) || anterior.Familia == Familia.Churros));
    }

    private static ReglaDto[] ReglasDelComponente(ProductoDto producto, Componente grupo)
    {
        var reglas = grupo.Familia == Familia.Palomitas
            ? ReglasCatalogoDulceria.LimitarPalomitasPorSabores(producto, grupo.Reglas) : grupo.Reglas;
        if (producto.CodigoCatalogo == CodigoComboClasico && grupo.Familia == Familia.Palomitas &&
            producto.Descripcion?.Contains("palomitas para llevar", StringComparison.OrdinalIgnoreCase) == true)
            return reglas.Select(regla => regla.TipoModificador == "size" && regla.Opciones.Any(o => o.CodigoCatalogo == "16514")
                ? regla with { Opciones = regla.Opciones.Where(o => o.CodigoCatalogo == "16514").ToArray() } : regla).ToArray();

        if (grupo.Familia != Familia.HotDog)
            return reglas;
        return reglas.SelectMany(DistinguirTamanoDeHotDog).ToArray();
    }

    private static ReglaDto[] DistinguirTamanoDeHotDog(ReglaDto regla)
    {
        if (regla.TipoModificador == "size" && regla.Opciones.Any(o => o.CodigoCatalogo is "29223" or "29258"))
            return [regla with { TipoModificador = "compound", Titulo = "TIPO DE HOT DOG" }];
        if (regla.TipoModificador != "flavor" || !regla.Opciones.Any(EsTamanoDeHotDog)) return [regla];

        var tamanos = regla.Opciones.Where(EsTamanoDeHotDog).ToArray();
        if (tamanos.Length == regla.Opciones.Length)
            return [regla with { TipoModificador = "size", Titulo = "SELECCIONA EL TAMAÑO" }];
        // El tamaño y el sabor pueden venir en una sola regla. Cada opción conserva su ID de venta.
        return [regla with { ReglaId = -regla.ReglaId, TipoModificador = "size", Titulo = "SELECCIONA EL TAMAÑO", Opciones = tamanos },
            regla with { Opciones = regla.Opciones.Where(o => !EsTamanoDeHotDog(o)).ToArray() }];
    }

    private static bool EsTamanoDeHotDog(OpcionDto opcion) => opcion.CodigoCatalogo is "25840" or "25841" or "25851" or "25852";

    private static ReglaDto[] RefrescosIncluidos(ReglaDto[] reglas)
    {
        var permitidas = reglas.Select(r => PasoDeRefresco(r) switch
        {
            "size" => r with { Opciones = r.Opciones.Where(EsOpcionDeRefresco).ToArray() },
            "flavor" => r with { Opciones = r.Opciones.Where(o => EsOpcionDeRefresco(o) && !Hielo.IsMatch(o.Nombre)).ToArray() },
            _ => r
        }).ToArray();
        var principales = permitidas.Where(r => PasoDeRefresco(r) is not null).GroupBy(PasoDeRefresco)
            .Select(paso => paso.OrderByDescending(r => r.Opciones.Any(o => o.Disponible))
                .ThenByDescending(r => r.Opciones.Any(o => o.Disponible && o.EsPredeterminada))
                .ThenByDescending(r => r.Opciones.Count(o => o.Disponible)).First())
            .ToHashSet();
        return permitidas.Where(regla => PasoDeRefresco(regla) is null || principales.Contains(regla))
            .Select(r => PasoDeRefresco(r) switch
            {
                "size" => FijarTamano(r),
                "hielo" => r with { Min = 0, Max = Math.Min(r.Max, 1) },
                _ => r
            })
            .ToArray();
    }

    private static bool EsOpcionDeRefresco(OpcionDto opcion) => !MarcaIcee.IsMatch(opcion.Nombre) &&
        opcion.CodigoCatalogo is not ("17866" or "19235" or "24099" or "22248" or "22249" or "22255"
            or "26582" or "18972" or "18976" or "18979" or "18982" or "26581" or "28712" or "21722");

    private static string? PasoDeRefresco(ReglaDto regla) =>
        regla.Opciones.Length != 0 && regla.Opciones.All(o => Hielo.IsMatch(o.Nombre)) ? "hielo" :
        regla.TipoModificador is "size" or "flavor" ? regla.TipoModificador : null;

    private static ReglaDto FijarTamano(ReglaDto regla)
    {
        var predeterminado = regla.Opciones.Where(o => o.Disponible)
            .OrderByDescending(o => o.EsPredeterminada).FirstOrDefault();
        return predeterminado is null ? regla : regla with
        {
            Min = 1,
            Max = 1,
            SeleccionFija = true,
            Opciones = [predeterminado with { EsPredeterminada = true }]
        };
    }
}
