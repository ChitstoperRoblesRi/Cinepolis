using Cinepolis.Domain;

namespace Cinepolis.Application;

internal static class PresentacionCatalogoDulceria
{
    private const string PalomitasJumbo = "18446";
    private const string PalomitasGrandes = "16512";
    private const string PalomitasParaLlevar = "16514";
    private const string RefrescoJumbo = "14089";
    private const string RefrescoComboJumbo = "21491";
    private const string AguaCielUnLitro = "275";
    private const string AguaCielUnLitroVip = "18791";
    private const string AguaUnLitroDos = "4334";
    private const string AguaUnLitroDosVip = "18793";
    private const string NachosGrandes = "14175";

    public static string Etiqueta(ProductoDto producto, ReglaDto regla, OpcionDto opcion) => (regla.TipoModificador, opcion.CodigoCatalogo) switch
    {
        ("size", PalomitasJumbo or RefrescoJumbo or RefrescoComboJumbo) => "Jumbo",
        ("size", PalomitasParaLlevar) => "Para llevar",
        ("size", "14087") when regla.SeleccionFija => "Mediano",
        ("flavor", "14120" or "17329") => "Coca-Cola® Sin Azúcar",
        ("flavor", "14212") when regla.GrupoTitulo?.Contains("personalizado", StringComparison.OrdinalIgnoreCase) == true => "Chico",
        ("size", NachosGrandes) => "Grandes",
        ("size", "25840" or "25851") => "Chico",
        ("size", "25841" or "25852") => "Jumbo",
        ("size" or "flavor", AguaCielUnLitro) => "Agua Ciel® 1 lt",
        ("flavor", AguaUnLitroDos or AguaUnLitroDosVip) when ComposicionComboDulceria.EsPaquete(producto) => "Agua Ciel® 1.2 L",
        ("flavor", AguaCielUnLitroVip) when ComposicionComboDulceria.EsPaquete(producto) => "Agua Ciel® 1 lt",
        ("size" or "flavor", "1783") => "Classic",
        ("size", "15973") when producto.CodigoCatalogo == "16454" => "M&M®",
        ("size" or "flavor", "21213") => "M&M's®",
        ("size" or "flavor", "8138") => "Oreo®",
        ("size", "18972") when producto.CodigoCatalogo is "17504" or "18972" or "23284" => "Grande",
        ("size", "22262" or "26160" or "26169" or "26442") when regla.SeleccionFija => "Jumbo",
        _ => opcion.Nombre
    };

    public static bool EsAguaIncluida(ProductoDto producto, ReglaDto regla, OpcionDto opcion) =>
        producto.Estructura == ProductoDulceriaEstructura.Combo.TextoSql() &&
        regla.TipoModificador == "flavor" &&
        (opcion.CodigoCatalogo is AguaCielUnLitro or AguaUnLitroDos or AguaUnLitroDosVip ||
            (opcion.CodigoCatalogo == AguaCielUnLitroVip && ComposicionComboDulceria.EsPaquete(producto)));

    public static bool EsBebidaConCervezaIncluida(ReglaDto regla, OpcionDto opcion) =>
        regla.BebidaConCerveza && regla.TipoModificador == "flavor" &&
        opcion.CodigoCatalogo is "17169" or "24975" or "26983";

    public static bool EsVarianteIncluida(ProductoDto producto, ReglaDto regla, OpcionDto opcion) =>
        (producto.CodigoCatalogo, regla.TipoModificador) switch
        {
            ("23035" or "18115", "flavor") => opcion.CodigoCatalogo is "1782" or "1783",
            ("14394", "flavor") => opcion.CodigoCatalogo is "1778" or "7272" or "23121",
            ("16454", "flavor") => opcion.CodigoCatalogo is "21213" or "8138" or "9692",
            ("16896", "size" or "flavor") => opcion.CodigoCatalogo is "25840" or "25841" or "29224" or "29225" or "29226" or "29228",
            _ => false
        };

    public static ILookup<string?, ReglaDto> TamanosPalomitas(IEnumerable<ReglaDto> reglas) =>
        reglas.Where(r => r.TipoModificador == "size" && !string.IsNullOrWhiteSpace(r.GrupoTitulo) &&
            r.Opciones.Any(o => o.CodigoCatalogo is PalomitasJumbo or PalomitasParaLlevar or PalomitasGrandes))
            .ToLookup(r => r.GrupoTitulo, StringComparer.OrdinalIgnoreCase);

    public static ReglaDto VincularSabores(ReglaDto sabor, ReglaDto tamano)
    {
        var limites = tamano.Opciones.Where(o => o.CodigoCatalogo is PalomitasJumbo or PalomitasParaLlevar or PalomitasGrandes)
            .ToDictionary(o => o.OpcionId, o => o.CodigoCatalogo == PalomitasParaLlevar ? 4 : 2);
        return sabor with
        {
            Min = Math.Min(sabor.Min, 1),
            Max = Math.Max(sabor.Max, limites.Values.Max()),
            BloquePalomitas = tamano.ReglaId,
            MaximosPorTamano = limites
        };
    }
}
