namespace Cinepolis.Application;

public sealed record ExclusionesDulceriaWeb(int ComplejoId, int[] Productos);
public sealed record SurtidoDulceriaWeb(int ComplejoId, int[]? Productos = null, bool Habilitada = true);

public sealed class DisponibilidadDulceriaWeb
{
    private readonly IReadOnlyDictionary<int, SurtidoDulceriaWeb> surtidos;
    private readonly ILookup<int, int> exclusiones;

    public DisponibilidadDulceriaWeb(IReadOnlyList<ExclusionesDulceriaWeb> exclusiones,
        IReadOnlyList<SurtidoDulceriaWeb>? surtidos = null)
    {
        this.exclusiones = exclusiones.SelectMany(e => e.Productos.Select(p => (e.ComplejoId, Producto: p)))
            .ToLookup(e => e.ComplejoId, e => e.Producto);
        this.surtidos = (surtidos ?? []).ToDictionary(e => e.ComplejoId);
    }

    public bool Permite(int complejoId, int productoId)
    {
        if (exclusiones[complejoId].Contains(productoId)) return false;
        if (!surtidos.TryGetValue(complejoId, out var surtido)) return true;
        return surtido.Habilitada && (surtido.Productos is null || surtido.Productos.Contains(productoId));
    }
}
