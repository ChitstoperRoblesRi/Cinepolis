using Cinepolis.Domain;

namespace Cinepolis.Application;

// La lista positiva autoriza únicamente funciones revisadas y tarifas adultas verificadas
// para el canal web. Un catálogo ausente nunca habilita un descuento.
public sealed record OfertaMartes(int FuncionId, int TipoBoletoId, decimal PrecioAdultoSemanal);
// Cada variante autorizada declara el SKU y sus opciones exactas (incluidos tamaño y sabor),
// así como los importes unitarios que deben figurar en el comprobante.
public sealed record LineaLunes(int ProductoId, int Cantidad, decimal PrecioUnitario, int[]? Opciones = null)
{
    public LineaLunes() : this(0,0,0) { }
}
public sealed record OfertaLunes(int FuncionId, int TipoBoletoId, decimal PrecioPorBoleto, LineaLunes[] Alimentos)
{
    public OfertaLunes() : this(0,0,0,[]) { }
}
public sealed record OfertaBoletoClub(string Codigo,int PromocionId,int FuncionId,int TipoBoletoId,decimal Precio);
public sealed class CanjeClub(int promocionMartesId, IReadOnlyList<OfertaMartes> ofertas,
    int promocionLunesId = 0, IReadOnlyList<OfertaLunes>? lunes = null, IReadOnlyList<OfertaBoletoClub>? especiales = null,
    IReadOnlyList<int>? promocionesConVisita = null)
{
    public bool EsPromocionConfigurada(int promocionId) => promocionId > 0 &&
        (promocionId == promocionMartesId || promocionId == promocionLunesId ||
            especiales?.Any(oferta => oferta.PromocionId == promocionId) == true);

    public async Task<IReadOnlyList<CupoClub>> ConsultarAsync(ITransaccionOrden tx, int socioId, int funcionId)
    {
        var martes = promocionMartesId > 0 && ofertas.Count(o => o.FuncionId == funcionId) == 1
            ? await tx.CupoPromocionAsync(socioId, funcionId, promocionMartesId, false) : null;
        var combo = promocionLunesId > 0 && (lunes ?? []).Any(o => o.FuncionId == funcionId)
            ? await tx.CupoPromocionAsync(socioId, funcionId, promocionLunesId, true) : null;
        return [new("martes", martes), new("lunes", combo)];
    }
    public async Task<OrdenCotizada> AplicarAsync(ITransaccionOrden tx, Checkout compra, OrdenCotizada orden, int? socio)
    {
        var cotizada = await CotizarBeneficioAsync(tx, compra, orden, socio);
        return cotizada with { PromocionSumaVisita = cotizada.PromocionId is int id && promocionesConVisita?.Contains(id) == true };
    }

    private async Task<OrdenCotizada> CotizarBeneficioAsync(ITransaccionOrden tx, Checkout compra, OrdenCotizada orden, int? socio)
    {
        if (compra.BeneficioClub is null) return orden;
        if (socio is not int titular) throw new ConflictoCompra("El beneficio requiere una cuenta Club autenticada.");
        if (compra.BeneficioClub is "bienvenida" or "cumpleanos" or "boletos_semestre")
            return await AplicarBoletoAsync(tx, compra, orden, titular);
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
                        p.OpcionesCotizadas.Order().SequenceEqual((linea.Opciones ?? []).Order()));
                    if (i < 0 || linea.PrecioUnitario < 0) break;
                    articulos.Add(pendientes[i] with { Precio = linea.PrecioUnitario });
                    pendientes.RemoveAt(i);
                }
                if (pendientes.Count != 0) continue;
                if (!await tx.PuedeCanjearAsync(titular, ofertaLunes.FuncionId, promocionLunesId, true))
                    throw new ConflictoCompra("Combo Lunes no disponible para este cine, fecha o cupo.");
                var entradas = orden.Boletos.Select(b => b with { Precio = ofertaLunes.PrecioPorBoleto }).ToArray();
                var subtotal = entradas.Sum(b => b.Precio) + articulos.Sum(p => p.Precio * p.Cantidad);
                if (compra.Pago.TotalEsperado != subtotal + orden.Cargo + orden.CargoExtra)
                    throw new ConflictoCompra("Confirma el total vigente del Combo Lunes.");
                return orden with { Boletos = entradas, Productos = articulos, Subtotal = subtotal,
                    Total = subtotal + orden.Cargo + orden.CargoExtra, PromocionId = promocionLunesId };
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

    private async Task<OrdenCotizada> AplicarBoletoAsync(ITransaccionOrden tx, Checkout compra, OrdenCotizada orden, int titular)
    {
        var candidatas = (especiales ?? []).Where(o => o.Codigo == compra.BeneficioClub &&
            o.FuncionId == compra.FuncionId && o.PromocionId > 0 && o.Precio > 0 &&
            orden.Boletos.Count > 0 && orden.Boletos.All(b => b.TipoBoletoId == o.TipoBoletoId)).ToArray();
        if (candidatas.Length != 1) throw new ConflictoCompra("Función o tarifa no participante.");
        var oferta = candidatas[0];
        var preferente = oferta.Codigo == "boletos_semestre";
        var boletos = orden.Boletos.OrderBy(b=>b.AsientoId).ToArray();
        if (!preferente && (boletos.Length != 2 || boletos.Any(b=>b.Precio != oferta.Precio)))
            throw new ConflictoCompra("El 2×1 requiere dos entradas con la tarifa participante.");
        var unidades = preferente ? boletos.Length : 1;
        if (!await tx.PuedeCanjearBoletoAsync(titular, oferta, unidades))
            throw new ConflictoCompra("El beneficio no está disponible para este socio, función o periodo.");
        var ajustados = boletos.Select((b,i)=>b with { Precio = preferente || i==0 ? oferta.Precio : 0m }).ToArray();
        var subtotal = orden.Subtotal - boletos.Sum(b=>b.Precio) + ajustados.Sum(b=>b.Precio);
        if (compra.Pago.TotalEsperado != subtotal + orden.Cargo + orden.CargoExtra)
            throw new ConflictoCompra("Confirma el total con el beneficio aplicado.");
        return orden with { Boletos=ajustados, Subtotal=subtotal, Total=subtotal+orden.Cargo+orden.CargoExtra,
            PromocionId=oferta.PromocionId, UnidadesPromocion=unidades };
    }
}

public sealed record CupoClub(string Beneficio, int? CanjesRestantes);
