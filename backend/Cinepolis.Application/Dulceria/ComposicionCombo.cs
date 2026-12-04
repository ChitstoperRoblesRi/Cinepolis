using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace Cinepolis.Application;

/// <summary>Reconcilia las unidades descritas con las distintas etiquetas de importación del mismo catálogo.</summary>
internal static class ComposicionCombo
{
    private static string Clave(string s) => string.Concat(s.ToLowerInvariant().Normalize(NormalizationForm.FormD)
        .Where(c => CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark)).Replace("®", "").Trim();

    private sealed record Familia(string Nombre, string Grupo, string Descripcion);
    private static readonly Familia[] Familias = [
        new("Palomitas", "palomitas", @"(?:canastas? de )?palomitas"),
        new("Bebida", @"bebidas?|refrescos?|\bref jumbo", @"(?:refrescos?|bebidas?|cervezas?)"),
        new("ICEE", "icee", "icee"), new("Agua", "agua", "aguas?"),
        new("Nachos", "nachos", "nachos"), new("Hot dog", "hot dog", "hot dogs?"),
        new("Pan", @"\bpan\b", "baguis?"), new("Queso", @"\bqueso\b", "baguis?"),
        new("Bagui", "bagui", "baguis?"), new("Cerveza", "cerveza", "cervezas?"),
        new("Frappé", "frapp", "frappes?"), new("Crepa", "crepa", "crepas?"),
        new("Platillo", "platillo", "platillos?"), new("Churros", "churros", "churros"),
        new("Snack", "snack", "snacks?"), new("Dulce", "snickers|lifesavers|dulce", @"(?:chocolates?|snickers|lifesavers|skittles|skwinkles|m&m)"),
        new("Producto personalizado", "personalizado", "productos? a elegir")
    ];

    private static int? Cantidad(string descripcion, Familia familia)
    {
        var m = Regex.Match(descripcion, @"\b(una?s?|unos?|dos|tres|cuatro|[1-9]\d*)\s+" + familia.Descripcion + @"\b");
        if (!m.Success) return Regex.IsMatch(descripcion, @"\b(?:tu|la|el)\s+" + familia.Descripcion + @"\b") ? 1 : null;
        return m.Groups[1].Value switch { "dos" => 2, "tres" => 3, "cuatro" => 4,
            var s when int.TryParse(s, out var n) => n, _ => 1 };
    }

    private sealed record Grupo(string Etiqueta, Familia? Familia, int? Unidad, ReglaDto[] Reglas);

    internal static ProductoDto Aplicar(ProductoDto producto, DatosCatalogo datos, IEnumerable<ReglaDto> reglas)
    {
        var completo = true;
        var componentes = Resolver(producto, datos, reglas, () => completo = false).ToArray();
        componentes = ConfigurarNachos(producto, componentes);
        return producto with { Reglas = componentes, Disponible = producto.Disponible && completo };
    }

    private static ReglaDto[] ConfigurarNachos(ProductoDto producto, ReglaDto[] reglas)
    {
        var nombreIncluyeNachos = Regex.IsMatch(Clave(producto.NombreProducto), @"\bnachos\b");
        return reglas.Select(regla =>
        {
            if (regla.GrupoTitulo is null || !Regex.IsMatch(Clave(regla.GrupoTitulo), @"\bnachos\b")) return regla;
            if (regla.TipoModificador == "extra" && regla.Opciones.Any(o => Clave(o.Nombre) == "extra queso"))
                return regla with { Min = 1, Opciones = regla.Opciones.Select(o => Clave(o.Nombre) == "extra queso"
                    ? o with { Extra = 22m, PrecioVariante = null, EsPredeterminada = true } : o).ToArray() };

            if (!nombreIncluyeNachos || regla.TipoModificador != "flavor") return regla;
            var precios = reglas.Where(r => r.GrupoTitulo == regla.GrupoTitulo && r.TipoModificador == "size")
                .SelectMany(r => r.Opciones)
                .Where(o => Clave(o.Nombre) is "chico" or "chicos" or "grande" or "grandes")
                .ToDictionary(o => o.OpcionId, o => Clave(o.Nombre) is "chico" or "chicos" ? 18m : 20m);
            return regla with { Opciones = regla.Opciones.Select(o => Clave(o.Nombre) == "doritos nacho" && precios.Count > 0
                ? o with { ExtrasPorOpcion = precios, PrecioVariante = null } : o).ToArray() };
        }).ToArray();
    }

    private static IEnumerable<ReglaDto> Resolver(ProductoDto producto, DatosCatalogo datos, IEnumerable<ReglaDto> reglas,
        Action faltaUnidad)
    {
        var descripcion = Clave(producto.Descripcion ?? "");
        var grupos = reglas.GroupBy(r => (r.GrupoTitulo, r.BloquePalomitas)).Select(g =>
        {
            var etiqueta = Clave(g.Key.GrupoTitulo ?? "");
            var familia = Familias.FirstOrDefault(f => Regex.IsMatch(etiqueta, f.Grupo));
            if (familia is null && g.Any(r => r.TipoModificador == "size" &&
                r.Opciones.Any(o => Clave(o.Nombre).Contains("churros bites"))))
                familia = Familias.First(f => f.Nombre == "Churros");
            var sufijo = Regex.Match(etiqueta, @"\s\(?(\d+)\)?(?:\s+\d+)*$");
            int? unidad = sufijo.Success ? int.Parse(sufijo.Groups[1].Value) :
                etiqueta.StartsWith("primera ") ? 1 : etiqueta.StartsWith("segunda ") ? 2 : null;
            return new Grupo(etiqueta, familia, unidad, g.ToArray());
        }).ToArray();
        foreach (var familia in grupos.GroupBy(g => g.Familia))
        {
            var f = familia.Key;
            if (f is null)
            {
                foreach (var alias in familia.GroupBy(g => g.Etiqueta))
                {
                    if (alias.Key.Contains("complemento") && Regex.IsMatch(descripcion, @"^\d+ refresco.+ y \d+ bagui a elegir\.$"))
                        continue;
                    foreach (var paso in alias.SelectMany(g => g.Reglas).GroupBy(r => (r.TipoModificador, Clave(r.Titulo), r.Min, r.Max)))
                        yield return paso.First() with { GrupoTitulo = alias.First().Reglas[0].GrupoTitulo,
                            Opciones = OpcionesUnicas(paso.SelectMany(r => r.Opciones)) };
                }
                continue;
            }
            var cantidad = Cantidad(descripcion, f);
            var numeradas = familia.Where(g => g.Unidad.HasValue).ToArray();
            // Sin composición declarada se conservan las variantes locales. Un encabezado sin número
            // sí puede ser alias de las mismas unidades explícitamente numeradas.
            if (cantidad is null && numeradas.Length == 0 && familia.Count() > 1)
            {
                foreach (var r in familia.SelectMany(g => g.Reglas)) yield return Filtrar(r, f, descripcion, producto, datos);
                continue;
            }
            var sinNumero = familia.Where(g => !g.Unidad.HasValue).GroupBy(g => g.Etiqueta)
                .SelectMany(g => g.Select((x, i) => (x, unidad: i + 1))).ToDictionary(p => p.x, p => p.unidad);
            var unidades = familia.GroupBy(g => g.Unidad ?? sinNumero[g]).OrderBy(g => g.Key).ToArray();
            // Si el catálogo personaliza esta familia pero pierde una unidad descrita, no vender un combo incompleto.
            if (cantidad is int necesarias && unidades.Count(u => u.Key >= 1 && u.Key <= necesarias) < necesarias)
                faltaUnidad();
            foreach (var unidad in unidades)
            {
                if (cantidad.HasValue && unidad.Key > cantidad.Value) continue;
                var fuentes = unidad.OrderByDescending(g => g.Unidad.HasValue)
                    .ThenByDescending(g => g.Etiqueta.StartsWith("personalizar") || g.Etiqueta.StartsWith("selecciona el"))
                    .ThenBy(g => g.Reglas.Min(r => r.ReglaId)).ToArray();
                var principal = fuentes[0];
                var etiquetaUnidad = $"{f.Nombre} {unidad.Key}";
                if (f.Nombre == "Hot dog" && PasosHotDog(fuentes, etiquetaUnidad, datos.SkuProducto == "16896") is { } hotDog)
                {
                    foreach (var regla in hotDog) yield return regla;
                    continue;
                }
                // Pueden ser dos desgloses incompatibles de un hot dog o un bagui. Conservar sus pasos juntos.
                var unificar = f.Nombre is "Bebida" or "Palomitas" or "ICEE" or "Agua" or "Cerveza" or "Crepa" or "Frappé" or "Churros" or "Dulce" or "Snack";
                var iceeConSkwinkles = f.Nombre == "ICEE" && datos.SkuProducto == "17504";
                var pasos = (unificar ? fuentes.SelectMany(g => g.Reglas) : principal.Reglas)
                    .GroupBy(r => (r.TipoModificador, Accion: r.TipoModificador == "size" ||
                        (r.TipoModificador == "flavor" && !iceeConSkwinkles) ||
                        (unificar && r.Opciones.All(o => Clave(o.Nombre).Contains("hielo"))) ? "" : Clave(r.Titulo)));
                var bloque = principal.Reglas.First().BloquePalomitas;
                foreach (var paso in pasos)
                {
                    var primera = paso.First();
                    var opciones = OpcionesUnicas(paso.SelectMany(r => Filtrar(r, f, descripcion, producto, datos).Opciones));
                    if (iceeConSkwinkles)
                    {
                        if (primera.TipoModificador == "size")
                            opciones = opciones.Select(o => Clave(o.Nombre) == "icee" ? o with { Nombre = "Grande" } : o).ToArray();
                        if (primera.TipoModificador == "extra" && Clave(primera.Titulo).Contains("topping"))
                            primera = primera with { Min = 0, Max = opciones.Length, Titulo = "ELIGE TUS TOPPINGS" };
                    }
                    var soloCerveza = SoloCerveza(f, descripcion);
                    if (soloCerveza && primera.TipoModificador == "ingredient" && opciones.All(o => Clave(o.Nombre).Contains("hielo"))) continue;
                    var nombre = f.Nombre == "Bebida" && familia.Any(g => g.Etiqueta.Contains("refresco") || g.Etiqueta.Contains("ref jumbo"))
                        && !descripcion.Contains("cerveza") && !familia.Any(g => g.Etiqueta.Contains("cerveza")) ? "Refresco" : soloCerveza ? "Cerveza" : f.Nombre;
                    yield return primera with { GrupoTitulo = $"{nombre} {unidad.Key}", BloquePalomitas = bloque, Opciones = opciones };
                }
            }
        }
    }

    private static OpcionDto[] OpcionesUnicas(IEnumerable<OpcionDto> opciones) =>
        opciones.GroupBy(o => Clave(o.Nombre)).Select(g => g.OrderByDescending(o => o.Disponible).First()).ToArray();

    private static ReglaDto[]? PasosHotDog(Grupo[] fuentes, string etiqueta, bool incluidoSinRecargo)
    {
        var reglas = fuentes.SelectMany(g => g.Reglas).ToArray();
        var tamanos = reglas.SelectMany(r => r.Opciones).Where(o => Clave(o.Nombre) is "chico" or "jumbo");
        var presentacion = reglas.FirstOrDefault(r => r.TipoModificador == "size");
        var tamano = reglas.FirstOrDefault(r => r != presentacion && r.Opciones.Any(o => Clave(o.Nombre) is "chico" or "jumbo"));
        if (presentacion is null || tamano is null) return null;
        var preparados = reglas.SelectMany(r => r.Opciones).Where(o => Clave(o.Nombre).StartsWith("hot dog") &&
                (!incluidoSinRecargo || Clave(o.Nombre) is not ("hot dog chico" or "hot dog jumbo")))
            .OrderByDescending(o => Clave(o.Nombre) == "hot dog tradicional")
            .Select(o => Clave(o.Nombre) is "hot dog" or "hot dog individual" or "hot dog individual vip"
                ? o with { Nombre = "Hot dog tradicional" } : o);
        var opciones = OpcionesUnicas(preparados);
        if (opciones.Length == 0) return null;
        OpcionDto PrecioIncluido(OpcionDto opcion) => incluidoSinRecargo
            ? opcion with { Extra = 0m, PrecioVariante = null }
            : opcion;
        return [presentacion with { GrupoTitulo = etiqueta, ReglaId = -presentacion.ReglaId,
                TipoModificador = "compound", Titulo = "TIPO DE HOT DOG", Min = 1, Max = 1,
                Opciones = [new(-presentacion.ReglaId, "Hot dog individual", 0, null,
                    reglas.Where(r => r.TipoModificador == "size").SelectMany(r => r.Opciones)
                        .Where(o => !string.IsNullOrWhiteSpace(o.ImagenUrl))
                        .OrderByDescending(o => Clave(o.Nombre) == "hot dog individual")
                        .Select(o => o.ImagenUrl).FirstOrDefault())] },
            tamano with { GrupoTitulo = etiqueta, TipoModificador = "size", Titulo = "SELECCIONA EL TAMAÑO", Min = 1, Max = 1,
                Opciones = OpcionesUnicas(tamanos).Select(o => PrecioIncluido(o) with { Nombre = "Hot dog " + Clave(o.Nombre) }).ToArray() },
            presentacion with { GrupoTitulo = etiqueta, TipoModificador = "flavor", Titulo = "SELECCIONA LA PREPARACIÓN",
                Min = 1, Max = 1, Opciones = opciones.Select(PrecioIncluido).ToArray() }];
    }

    private static bool SoloCerveza(Familia f, string descripcion) => f.Nombre is "Bebida" or "Cerveza" &&
        descripcion.Contains("cerveza") && !Regex.IsMatch(descripcion, "refresco|bebidas? a elegir");

    private static ReglaDto Filtrar(ReglaDto r, Familia f, string descripcion, ProductoDto producto, DatosCatalogo datos)
    {
        if (f.Nombre == "Palomitas" && r.TipoModificador == "size" &&
            Clave(producto.NombreProducto) == "combo clasico" && descripcion.Contains("palomitas para llevar"))
            return r with { Opciones = r.Opciones.Where(o => Clave(o.Nombre) == "para llevar").ToArray() };

        if (f.Nombre == "Dulce")
        {
            if (r.TipoModificador == "flavor" && descripcion.Contains("skwinkles") && descripcion.Contains("salsagh"))
                return r with { Opciones = r.Opciones.Where(o => Clave(o.Nombre).Contains("salsagh")).ToArray() };
            if (descripcion.Contains("m&m") && descripcion.Contains("sabor cacahuate"))
                return r with { Opciones = r.TipoModificador == "flavor"
                    ? r.Opciones.Where(o => Clave(o.Nombre).Contains("cacahuate")).ToArray()
                    : r.Opciones.Select(o => o with { Nombre = o.Nombre.Split('/')[0].Trim() }).ToArray() };
        }
        if (SoloCerveza(f, descripcion))
        {
            if (r.TipoModificador == "size") return r with { Opciones = r.Opciones.Select(o =>
                Clave(o.Nombre) is "jumbo" or "refresco" ? o with { Nombre = "Cerveza incluida" } : o).ToArray() };
            if (r.TipoModificador == "flavor") return r with { Opciones = r.Opciones.Where(o =>
                datos.SkuOpciones.GetValueOrDefault(o.OpcionId) is "1067" or "17169" or "4039" or "4664" or "4666" or
                  "4667" or "4668" or "5188" or "924" or "925" or "927" || Clave(o.Nombre).StartsWith("cerveza ")).ToArray() };
        }
        var refresco = f.Nombre == "Bebida" && (descripcion.Contains("refresco") ||
            Clave(r.GrupoTitulo ?? "").Contains("refresco"));
        if (f.Nombre == "Producto personalizado" && r.TipoModificador == "flavor")
            return ConfigurarSeleccionPersonalizada(r, datos);
        if (!refresco) return r;
        // Algunos SKU de ICEE se importaron con etiquetas genéricas como «Mango» y «Cereza».
        // El mismo nombre puede ser legítimo en otro producto.
        bool Icee(OpcionDto o) => datos.SkuOpciones.GetValueOrDefault(o.OpcionId) is
            "17866" or "19235" or "24099" or "22248" or "22249" or "22255" or "26582" or
            "18972" or "18976" or "18979" or "18982" or "26581" ||
            Regex.IsMatch(Clave(o.Nombre), @"\b(?:icee|ice gd)\b");
        return r with { Opciones = r.Opciones.Where(o => descripcion.Contains("icee") || !Icee(o))
            .Where(o => !refresco || r.TipoModificador != "flavor" ||
                datos.SkuOpciones.GetValueOrDefault(o.OpcionId) is "4334" or "18793" ||
                !Regex.IsMatch(Clave(o.Nombre), @"^\d+([.,]\d+)?\s*(l|lt|ml)$"))
            .Select(o => !refresco ? o : datos.SkuOpciones.GetValueOrDefault(o.OpcionId) switch
            {
                _ when r.TipoModificador == "size" && Regex.IsMatch(descripcion, @"refrescos? (?:tamano )?medianos?\b") &&
                    Clave(o.Nombre) is "jumbo" or "refresco" => o with { Nombre = "Mediano" },
                "17329" => o with { Nombre = "Coca-Cola® Zero Azúcar" }, "26560" => o with { Nombre = "Del Valle Frut®" },
                "19211" => o with { Nombre = "Manzana" }, "275" when r.TipoModificador == "flavor" => o with { Nombre = "Agua Ciel® 1 lt" },
                "4334" or "18793" when r.TipoModificador == "flavor" => o with { Nombre = "Agua Ciel® 1.2 L" },
                _ when Clave(o.Nombre) == "seleccion bebidas cb ref jumbo" => o with { Nombre = "Jumbo" }, _ => o
            }).ToArray() };
    }

    // Orden del catálogo tradicional por familias. Light y Oreo se agrupan con su bebida y helado.
    private static readonly string[] OrdenSeleccionPersonalizada =
    [
        "18670", "19235", "17866", "24099", "26582", "24955", "14563", "14212", "25484", "1782",
        "17327", "21709", "17329", "17756", "23534", "21710", "17328", "14564", "21213", "8138",
        "25486", "25485", "9692", "16852"
    ];

    private static ReglaDto ConfigurarSeleccionPersonalizada(ReglaDto regla, DatosCatalogo datos)
    {
        string? Sku(OpcionDto opcion) => datos.SkuOpciones.GetValueOrDefault(opcion.OpcionId);
        return regla with
        {
            Opciones = regla.Opciones.Select(opcion =>
            {
                var sku = Sku(opcion);
                return opcion with
                {
                    Nombre = sku switch
                    {
                        "14212" => "Chico", "21213" => "M&M's®", "8138" => "Oreo®",
                        "17866" => "ICEE Grande Frambuesa Azul", _ => opcion.Nombre
                    },
                    Extra = sku is "23534" or "23223" ? 5m : 0m,
                    PrecioVariante = null,
                    EsPredeterminada = sku == "18670"
                };
            })
            .OrderBy(opcion =>
            {
                var posicion = Array.IndexOf(OrdenSeleccionPersonalizada, Sku(opcion));
                return posicion < 0 ? int.MaxValue : posicion;
            }).ToArray()
        };
    }
}
