using System.Text.RegularExpressions;
using Cinepolis.Domain;

namespace Cinepolis.Application;

public interface IValidadorSeleccionDulceria
{
    OpcionDto[] Validar(ProductoDto producto, int[] seleccion);
}

public sealed class ValidadorSeleccionDulceria : IValidadorSeleccionDulceria
{
    private static readonly Regex Hielo = new(@"\bhielos?\b", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

    public OpcionDto[] Validar(ProductoDto producto, int[] seleccion)
    {
        var ids = seleccion.ToHashSet();
        if (ids.Count != seleccion.Length)
            throw new ConflictoCompra("Revisa las opciones de " + producto.NombreProducto + ".");
        ids.UnionWith(producto.Reglas.Where(r => r.SeleccionFija).SelectMany(r => r.Opciones)
            .Where(o => o.Disponible && o.EsPredeterminada).Select(o => o.OpcionId));
        var opciones = producto.Reglas.SelectMany(r => r.Opciones).Where(o => ids.Contains(o.OpcionId)).ToArray();
        bool FueraDeRango(ReglaDto regla)
        {
            var maximo = regla.MaximosPorTamano?.Where(t => ids.Contains(t.Key)).Select(t => t.Value)
                .DefaultIfEmpty(regla.Max).Min() ?? regla.Max;
            var cantidad = regla.Opciones.Count(o => ids.Contains(o.OpcionId));
            // El cliente del proyecto siempre ofrece el hielo como opcional.
            var hieloOpcional = Hielo.IsMatch($"{regla.Titulo} {regla.GrupoTitulo}") ||
                (regla.Opciones.Length > 0 && regla.Opciones.All(o => Hielo.IsMatch(o.Nombre)));
            return cantidad < (hieloOpcional ? 0 : regla.Min) || cantidad > maximo;
        }
        if (!producto.Disponible || opciones.Any(o => !o.Disponible))
            throw new ConflictoCompra("Producto no disponible con las opciones elegidas en este complejo.");
        if (opciones.Length != ids.Count || producto.Reglas.Any(FueraDeRango))
            throw new ConflictoCompra("Revisa las opciones de " + producto.NombreProducto + ".");
        return opciones;
    }
}
