namespace Cinepolis.Domain;

/// <summary>Expresa los importes del catálogo del prototipo como base más diferenciales.</summary>
public interface IPrecioDulceriaStrategy
{
    bool Aplica(int grupos);
    decimal Base(decimal precioCatalogo, IEnumerable<decimal> importesPredeterminados);
    decimal Diferencial(decimal importe, decimal precioCatalogo, decimal precioBase, decimal minimoRegla);
}

public sealed class EstrategiaPrecioProductoBase : IPrecioDulceriaStrategy
{
    public bool Aplica(int grupos) => grupos <= 1;

    public decimal Base(decimal precioCatalogo, IEnumerable<decimal> importesPredeterminados) =>
        precioCatalogo - importesPredeterminados.Where(importe => importe < precioCatalogo).Sum();

    public decimal Diferencial(decimal importe, decimal precioCatalogo, decimal precioBase, decimal minimoRegla) =>
        importe > 0m && importe >= precioCatalogo ? Math.Max(0m, importe - precioBase) : importe;
}

public sealed class EstrategiaPrecioCombo : IPrecioDulceriaStrategy
{
    public bool Aplica(int grupos) => grupos > 1;
    public decimal Base(decimal precioCatalogo, IEnumerable<decimal> importesPredeterminados) => precioCatalogo;

    public decimal Diferencial(decimal importe, decimal precioCatalogo, decimal precioBase, decimal minimoRegla) =>
        importe - minimoRegla;
}
