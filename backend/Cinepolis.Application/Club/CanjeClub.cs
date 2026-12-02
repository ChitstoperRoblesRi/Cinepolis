using Cinepolis.Domain;

namespace Cinepolis.Application;

// La lista positiva autoriza únicamente funciones revisadas y tarifas adultas verificadas
// para el canal web. Un catálogo ausente nunca habilita un descuento.
public sealed record OfertaMartes(int FuncionId, int TipoBoletoId, decimal PrecioAdultoSemanal);
// Cada variante autorizada declara el SKU y sus opciones exactas (incluidos tamaño y sabor),
// así como los importes unitarios que deben figurar en el comprobante.
public sealed record LineaLunes(int ProductoId, int Cantidad, int[] Opciones, decimal PrecioUnitario);
public sealed record OfertaLunes(int FuncionId, int TipoBoletoId, decimal PrecioPorBoleto, LineaLunes[] Alimentos);
public sealed class CanjeClub(int promocionMartesId, IReadOnlyList<OfertaMartes> ofertas,
    int promocionLunesId = 0, IReadOnlyList<OfertaLunes>? lunes = null)
{
    public async Task<OrdenCotizada> AplicarAsync(ITransaccionOrden tx, Checkout compra, OrdenCotizada orden, int? socio)
    {
        if (compra.BeneficioClub is null) return orden;
        if (socio is not int titular) throw new ConflictoCompra("El beneficio requiere una cuenta Club autenticada.");
        if (compra.BeneficioClub == "lunes")
        {
            if (compra.Pago.FormaPago == "Puntos" || orden.Boletos.Count != 2 || promocionLunesId <= 0)
                throw new ConflictoCompra("Combo Lunes requiere dos entradas y no admite pago con puntos.");
            foreach (var ofertaLunes in lunes ?? [])
            {
                if (ofertaLunes.FuncionId != compra.FuncionId || ofertaLunes.PrecioPorBoleto <= 0 ||
                    orden.Boletos.Any(b => b.TipoBoletoId != ofertaLunes.TipoBoletoId) ||
                    ofertaLunes.Alimentos is not {Length: > 0} || ofertaLunes.Alimentos.Length != orden.Productos.Count) continue;
                var pendientes = orden.Productos.ToList();
                var articulos = new List<Articulo>();
                foreach (var linea in ofertaLunes.Alimentos)
                {
                    var i = pendientes.FindIndex(p => p.ProductoId == linea.ProductoId && p.Cantidad == linea.Cantidad &&
                        linea.Opciones != null && p.OpcionesCotizadas.Order().SequenceEqual(linea.Opciones.Order()));
                    if (i < 0 || linea.PrecioUnitario < 0) break;
                    articulos.Add(pendientes[i] with { Precio = linea.PrecioUnitario });
                    pendientes.RemoveAt(i);
                }
                if (pendientes.Count != 0) continue;
                if (!await tx.PuedeCanjearAsync(titular, ofertaLunes.FuncionId, promocionLunesId, true))
                    throw new ConflictoCompra("Combo Lunes no disponible para este cine, fecha o cupo.");
                var entradas = orden.Boletos.Select(b => b with { Precio = ofertaLunes.PrecioPorBoleto }).ToArray();
                var subtotal = entradas.Sum(b => b.Precio) + articulos.Sum(p => p.Precio * p.Cantidad);
                if (compra.Pago.TotalEsperado != subtotal + orden.Cargo)
                    throw new ConflictoCompra("Confirma el total vigente del Combo Lunes.");
                return orden with { Boletos = entradas, Productos = articulos, Subtotal = subtotal,
                    Total = subtotal + orden.Cargo, PromocionId = promocionLunesId };
            }
            throw new ConflictoCompra("La función y los alimentos no coinciden con una variante autorizada de Combo Lunes.");
        }
        if (compra.BeneficioClub != "martes") throw new ConflictoCompra("Beneficio no habilitado para este checkout.");
        var candidatas = ofertas.Where(o => o.FuncionId == compra.FuncionId).ToArray();
        if (promocionMartesId <= 0 || candidatas.Length != 1)
            throw new ConflictoCompra("No hay una tarifa Club autorizada para esta función.");
        var oferta = candidatas[0];
        var boletos = orden.Boletos.OrderBy(b => b.AsientoId).ToArray();
        if (boletos.Length != 2 || oferta.PrecioAdultoSemanal <= 0 ||
            boletos.Any(b => b.TipoBoletoId != oferta.TipoBoletoId || b.Precio != oferta.PrecioAdultoSemanal))
            throw new ConflictoCompra("Este canje requiere dos boletos con la tarifa adulta participante.");
        if (!await tx.PuedeCanjearAsync(titular, oferta.FuncionId, promocionMartesId, false))
            throw new ConflictoCompra("La promoción no está vigente para esta compra o se agotó el cupo diario.");
        var descuento = boletos[1].Precio;
        boletos[1] = boletos[1] with { Precio = 0m };
        var resultado = orden with { Boletos = boletos, PromocionId = promocionMartesId,
            Total = orden.Total - descuento, Subtotal = orden.Subtotal - descuento };
        if (compra.Pago.TotalEsperado != resultado.Total)
            throw new ConflictoCompra("Confirma el total con el beneficio aplicado; los cargos y alimentos conservan su precio.");
        return resultado;
    }
}
