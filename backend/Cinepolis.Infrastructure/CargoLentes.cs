namespace Cinepolis.Infrastructure;

/// <summary>
/// Cargo por lentes de las funciones 3D: el que cada complejo tiene en <c>complejo.cargo_lentes_3d</c> (se administra
/// desde gestión). Aplica a los formatos de proyección que usan lentes; si el complejo tiene 0 o nada, no se cobra.
/// </summary>
internal static class CargoLentes
{
    /// <summary>Formatos de proyección (<c>formato_sala.nombre_formato</c>) que usan lentes.</summary>
    public static readonly string[] Formatos = ["3D", "IMAX 3D"];

    /// <summary>
    /// Cargo por boleto de la función. Requiere los alias <c>f</c> (funcion) y <c>s</c> (sala) y el parámetro
    /// <c>@FormatosLentes</c> (<see cref="Formatos"/>).
    /// </summary>
    public const string Sql = """
        CASE WHEN (SELECT fs.nombre_formato FROM public.formato_sala fs WHERE fs.formato_id = f.formato_id) = ANY(@FormatosLentes)
            THEN coalesce((SELECT cx.cargo_lentes_3d FROM public.complejo cx WHERE cx.complejo_id = s.complejo_id), 0)
            ELSE 0 END
        """;
}
