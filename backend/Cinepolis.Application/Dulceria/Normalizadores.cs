namespace Cinepolis.Application;

/// <summary>Identificadores externos que distinguen presentaciones importadas.</summary>
public sealed record DatosCatalogo(string? SkuProducto, bool EsCombo, IReadOnlyDictionary<int, string> SkuOpciones);

/// <summary>Transforma un catálogo conservando sus identificadores de compra.</summary>
public interface INormalizadorCatalogoHandler
{
    /// <summary>Transforma el producto recibido de la etapa anterior.</summary>
    ProductoDto Normalizar(ProductoDto producto, DatosCatalogo datos);
}

/// <summary>Aplica en orden las etapas registradas para consulta y checkout.</summary>
public sealed class NormalizadorCatalogo(IEnumerable<INormalizadorCatalogoHandler> etapas)
{
    /// <summary>Devuelve las reglas normalizadas del producto.</summary>
    public ProductoDto Normalizar(ProductoDto producto, DatosCatalogo datos) =>
        etapas.Aggregate(producto, (actual, etapa) => etapa.Normalizar(actual, datos));
}

/// <summary>Recupera la capacidad de agua embotellada a partir de la presentación de origen.</summary>
public sealed class NormalizadorCapacidadesHandler : INormalizadorCatalogoHandler
{
    /// <inheritdoc/>
    public ProductoDto Normalizar(ProductoDto producto, DatosCatalogo datos) => producto with
    {
        Reglas = producto.Reglas.Select(r => r.TipoModificador != "size" ? r : r with
        {
            Opciones = r.Opciones.Select(o => datos.SkuOpciones[o.OpcionId] == "275" &&
                o.Nombre.Trim().Equals("agua embotellada", StringComparison.OrdinalIgnoreCase)
                ? o with { Nombre = "1 lt" } : o).ToArray()
        }).ToArray()
    };
}

/// <summary>Corrige etiquetas importadas y ordena palomitas, bebidas y complementos del combo.</summary>
public sealed class NormalizadorCombosHandler : INormalizadorCatalogoHandler
{
    /// <inheritdoc/>
    public ProductoDto Normalizar(ProductoDto producto, DatosCatalogo datos)
    {
        if (datos.SkuProducto == "29223") return SepararHotDogIndividual(producto);
        if (datos.SkuProducto == "18972") return OrdenarIceeIndividual(producto);
        if (datos.SkuProducto is "14089" or "14575") return NormalizarBebidaIndividual(producto, datos);

        var reglas = producto.Reglas.Select(r =>
        {
            var opciones = r.Opciones.Select(o =>
            {
                if (datos.EsCombo && datos.SkuProducto is "23035" or "18115" && r.TipoModificador == "flavor" &&
                    datos.SkuOpciones.GetValueOrDefault(o.OpcionId) is "1782" or "1783")
                    return o with { Extra = 0m, PrecioVariante = null };

                if (datos.SkuProducto != "16454") return o;

                return datos.SkuOpciones.GetValueOrDefault(o.OpcionId) switch
                {
                    "15973" when r.TipoModificador == "size" => o with { Nombre = "M&M®" },
                    "21213" => o with { Nombre = "M&M's®" },
                    "8138" => o with { Nombre = "Oreo®" },
                    _ when o.Nombre.Trim().Equals("helado micha no usar", StringComparison.OrdinalIgnoreCase)
                        => o with { Nombre = "M&M's®" },
                    _ => o
                };
            });
            return r with { Opciones = opciones.ToArray() };
        });
        if (datos.EsCombo)
        {
            producto = ComposicionCombo.Aplicar(producto, datos, reglas);
            reglas = NumerarComponentes(producto.Reglas.OrderBy(OrdenComponente).ToArray());
        }
        if (producto.NombreProducto.Contains("maxicombo", StringComparison.OrdinalIgnoreCase))
            reglas = reglas.GroupBy(r => r.GrupoTitulo).SelectMany(DesglosarHotDog);
        return producto with { Reglas = reglas.ToArray() };
    }

    private static ProductoDto NormalizarBebidaIndividual(ProductoDto producto, DatosCatalogo datos)
    {
        var esRefresco = datos.SkuProducto == "14089";
        var skuPortada = esRefresco ? "14089" : "275";
        string? Sku(OpcionDto opcion) => datos.SkuOpciones.GetValueOrDefault(opcion.OpcionId);

        var gruposHielo = esRefresco ? producto.Reglas.Where(r => r.TipoModificador == "ingredient" &&
            r.Opciones.Length > 0 && r.Opciones.All(o => o.Nombre.Contains("hielo", StringComparison.OrdinalIgnoreCase)))
            .OrderByDescending(r => r.Titulo.Contains("hielo", StringComparison.OrdinalIgnoreCase)).ToArray() : [];
        var hielo = gruposHielo.FirstOrDefault();
        var reglas = producto.Reglas.Where(r => !gruposHielo.Contains(r) || r == hielo).Select(r =>
        {
            if (r == hielo)
                return r with { Titulo = "Cantidad de hielo", GrupoTitulo = null, Min = 0, Max = 1,
                    Opciones = gruposHielo.SelectMany(g => g.Opciones).GroupBy(o => Sku(o) ?? o.Nombre)
                        .Select(g => g.OrderByDescending(o => o.Disponible).First()).ToArray() };

            var portada = r.TipoModificador == "size" ? r.Opciones.FirstOrDefault(o => Sku(o) == skuPortada) : null;
            if (portada is null) return r;
            return r with { Opciones = r.Opciones.Select(o => o with
            {
                Nombre = Sku(o) == skuPortada ? esRefresco ? "Jumbo" : "Agua Ciel® 1 lt" : o.Nombre,
                Extra = o.Extra - portada.Extra,
                PrecioVariante = null,
                EsPredeterminada = Sku(o) == skuPortada
            }).ToArray() };
        }).ToArray();
        return producto with { Reglas = reglas };
    }

    private static ProductoDto SepararHotDogIndividual(ProductoDto producto) => producto with
    {
        Reglas = producto.Reglas.SelectMany(regla =>
        {
            if (regla.TipoModificador != "flavor") return new[] { regla };
            var tamanos = regla.Opciones.Where(EsTamanoHotDog).ToArray();
            var preparaciones = regla.Opciones.Where(o => !EsTamanoHotDog(o)).ToArray();
            if (tamanos.Length == 0 || preparaciones.Length == 0) return [regla];
            return [
                regla with { ReglaId = -regla.ReglaId, Titulo = "Selecciona el tamaño", GrupoTitulo = null,
                    TipoModificador = "size", Opciones = tamanos.Select(o => o with { PrecioVariante = null }).ToArray() },
                regla with { Titulo = "Elige la preparación", GrupoTitulo = null,
                    Opciones = preparaciones.Select(o => o with { PrecioVariante = null }).ToArray() }
            ];
        }).ToArray()
    };

    private static bool EsTamanoHotDog(OpcionDto opcion) =>
        opcion.Nombre.Equals("Chico", StringComparison.OrdinalIgnoreCase) ||
        opcion.Nombre.Equals("Jumbo", StringComparison.OrdinalIgnoreCase);

    private static ProductoDto OrdenarIceeIndividual(ProductoDto producto)
    {
        var tienePrimeraMitad = producto.Reglas.Any(r => r.Titulo.Contains("primera mitad", StringComparison.OrdinalIgnoreCase));
        var tieneSegundaMitad = producto.Reglas.Any(r => r.Titulo.Contains("segunda mitad", StringComparison.OrdinalIgnoreCase));
        return producto with
        {
            Reglas = producto.Reglas
                .Where(r => !tienePrimeraMitad || !tieneSegundaMitad || !r.Titulo.Equals("Elige el sabor", StringComparison.OrdinalIgnoreCase))
                .Select(r => r with
                {
                    GrupoTitulo = null,
                    Titulo = tieneSegundaMitad && r.Titulo.Equals("Elige el sabor", StringComparison.OrdinalIgnoreCase)
                        ? "Elige el sabor de la primera mitad" : r.Titulo,
                    Opciones = r.TipoModificador == "size"
                        ? r.Opciones.OrderBy(o => o.Nombre.Equals("Jumbo", StringComparison.OrdinalIgnoreCase)).ToArray()
                        : r.Opciones
                }).ToArray()
        };
    }

    private static IEnumerable<ReglaDto> DesglosarHotDog(IGrouping<string?, ReglaDto> grupo)
    {
        var tipo = grupo.FirstOrDefault(r => r.TipoModificador == "size");
        var sabor = grupo.FirstOrDefault(r => r.TipoModificador == "flavor");
        if (grupo.Key?.StartsWith("Hot dog", StringComparison.OrdinalIgnoreCase) != true ||
            grupo.Key.Contains("nachos", StringComparison.OrdinalIgnoreCase) || grupo.Count() != 2 ||
            tipo is null || sabor is null) return grupo;

        // La etapa fija usa una clave de presentación. Las dos selecciones del catálogo conservan sus FK.
        var fija = tipo with { ReglaId = -tipo.ReglaId, Min = 1, Max = 1,
            Opciones = [new(-tipo.ReglaId, "Hot dog individual", 0m, null,
                tipo.Opciones.Select(o => o.ImagenUrl).FirstOrDefault(url => !string.IsNullOrWhiteSpace(url)))],
            TipoModificador = "compound", Titulo = "TIPO DE HOT DOG" };
        var tieneTamanos = sabor.Opciones.All(o => o.Nombre is "Chico" or "Jumbo");
        var tamano = tieneTamanos ? sabor : tipo;
        var preparacion = tieneTamanos ? tipo : sabor;
        return [fija, tamano with { TipoModificador = "size", Titulo = "SELECCIONA EL TAMAÑO",
            Opciones = tamano.Opciones.OrderBy(o => o.Nombre == "Jumbo").Select(o => o with {
                Nombre = tieneTamanos ? "Hot dog " + o.Nombre.ToLowerInvariant() : "Tamaño incluido" }).ToArray() },
            preparacion with { TipoModificador = "flavor", Titulo = "SELECCIONA LA PREPARACIÓN",
            Opciones = preparacion.Opciones.Select(o => o.Nombre == "Hot Dog" ? o with { Nombre = "Hot dog tradicional" } : o).ToArray() }];
    }

    private static readonly string[] Bebidas = ["refresco", "bebida", "icee", "agua", "frapp", "cerveza", "café", "capuccino"];

    private static IEnumerable<ReglaDto> NumerarComponentes(ReglaDto[] reglas)
    {
        var nombres = new Dictionary<(string? Original, int? Bloque), string>();
        var componentes = reglas.Select(r => (r.GrupoTitulo, r.BloquePalomitas)).Distinct();
        foreach (var familia in componentes.GroupBy(c => NormalizadorEtiquetasPasoHandler.Nombre(c.GrupoTitulo)))
        {
            var unidades = familia.ToArray();
            for (var i = 0; i < unidades.Length; i++)
                nombres[unidades[i]] = unidades.Length == 1 ? familia.Key : $"{familia.Key} {i + 1}";
        }
        return reglas.Select(r => r with { GrupoTitulo = nombres[(r.GrupoTitulo, r.BloquePalomitas)] });
    }

    internal static bool EsBebida(ReglaDto regla) =>
        Bebidas.Any(b => regla.GrupoTitulo?.Contains(b, StringComparison.OrdinalIgnoreCase) == true);

    private static int OrdenComponente(ReglaDto regla)
    {
        if (regla.BloquePalomitas.HasValue) return 0;
        return EsBebida(regla) ? 1 : 2;
    }
}
