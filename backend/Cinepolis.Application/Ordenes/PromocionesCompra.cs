using System.ComponentModel.DataAnnotations;
using Cinepolis.Domain;

namespace Cinepolis.Application;

/// <summary>Tarjeta Mastercard validada para una promoción: solo los últimos cuatro dígitos y una huella, nunca el número.</summary>
public sealed record TarjetaPromocion(string Ultimos4, string Huella);

/// <summary>Promoción cobrada en una venta (<c>detalle_venta_promocion</c>).</summary>
public sealed record PromocionAplicada(int PromocionId, string Nombre, int Cantidad, decimal Descuento, int? FolioId);

/// <summary>
/// Lo que se quiere comprar y las promociones, folios y tarjeta elegidos. Los asientos van en el orden en que el cliente
/// los eligió: cada promoción toma los primeros que quedan libres.
/// </summary>
public sealed record SolicitudPromociones([Range(1, int.MaxValue)] int? FuncionId, [Range(1, int.MaxValue)] int? ComplejoId,
    [Required, MaxLength(ValidadorCheckout.MaxAsientos)] BoletoCompra[] Asientos, [Required, MaxLength(100)] ProductoCompra[] Productos,
    [MaxLength(20)] PromocionElegida[]? Promociones = null, [MaxLength(10)] string[]? Folios = null,
    [MaxLength(2048)] string? TarjetaPromocion = null);

public sealed record DescuentoAsiento(int AsientoId, decimal Descuento);
/// <summary>Resultado de un código escrito: si es un folio vigente y de qué promoción.</summary>
public sealed record FolioRevisado(string Codigo, bool Valido, string? Motivo, int? PromocionId);

/// <summary>Promociones de la compra con su estado y el descuento total, como los cobrará la compra.</summary>
public sealed record CotizacionPromociones(IReadOnlyList<PromocionEvaluada> Promociones, decimal Descuento, decimal DescuentoDulceria,
    IReadOnlyList<DescuentoAsiento> DescuentoAsientos, bool Incompatibles, IReadOnlyList<FolioRevisado> Folios, string? Tarjeta);

/// <summary>Valida el número de una tarjeta Mastercard (todos sus dígitos) y la reduce a una huella.</summary>
public static class ValidadorTarjeta
{
    /// <summary>Mastercard: 16 dígitos que empiezan con 51 a 55 o con 2221 a 2720, y el dígito verificador correcto (Luhn).</summary>
    public static string? Error(string? numero)
    {
        var digitos = Limpiar(numero);
        if (digitos.Length != 16) return "Escribe los 16 dígitos de tu tarjeta.";
        if (!EsMastercard(digitos)) return "La tarjeta no es Mastercard.";
        return Luhn(digitos) ? null : "Revisa el número de tu tarjeta.";
    }

    public static string Limpiar(string? numero) => new((numero ?? "").Where(c => c is not (' ' or '-')).ToArray());

    private static bool EsMastercard(string d)
    {
        if (!d.All(char.IsAsciiDigit)) return false;
        var dos = int.Parse(d[..2]);
        var cuatro = int.Parse(d[..4]);
        return dos is >= 51 and <= 55 || cuatro is >= 2221 and <= 2720;
    }

    private static bool Luhn(string d)
    {
        var suma = 0;
        for (var i = 0; i < d.Length; i++)
        {
            var n = d[d.Length - 1 - i] - '0';
            if (i % 2 == 1) n = n * 2 > 9 ? n * 2 - 9 : n * 2;
            suma += n;
        }
        return suma % 10 == 0;
    }
}

/// <summary>
/// Aplica el motor de promociones dentro de una transacción: en la cotización solo lee; en la compra bloquea folios,
/// cupos (la cuenta del socio ya está bloqueada) y la tarjeta, y exige que cada promoción elegida aplique completa.
/// </summary>
public static class PromocionesCompra
{
    public static async Task<CotizacionPromociones> CotizarAsync(ITransaccionOrden tx, SolicitudPromociones s, int? socioId,
        TarjetaPromocion? tarjeta, OrdenCompraBuilder builder)
    {
        if (s.FuncionId is null && s.ComplejoId is null) throw new ConflictoCompra("Indica la función o el complejo.");
        if (s.Asientos.Length > 0 && s.FuncionId is null) throw new ConflictoCompra("Los boletos requieren la función.");
        if (s.Asientos.DistinctBy(b => b.AsientoId).Count() != s.Asientos.Length) throw new ConflictoCompra("Hay asientos repetidos.");
        var boletos = new List<UnidadBoleto>();
        if (s.Asientos.Length > 0)
        {
            var tarifas = (await tx.TarifasCotizacionAsync(s.FuncionId!.Value, s.Asientos)).ToDictionary(t => t.AsientoId);
            foreach (var b in s.Asientos)
            {
                if (!tarifas.TryGetValue(b.AsientoId, out var t) || t.TipoBoletoId != b.TipoBoletoId)
                    throw new ConflictoCompra("Función o tarifa de boleto no disponible.");
                boletos.Add(new UnidadBoleto(b.AsientoId, t.Precio));
            }
        }
        var productos = new List<UnidadProducto>();
        if (s.Productos.Length > 0)
        {
            var compra = new Checkout(s.FuncionId, null, [], s.Productos, new PagoCompra("Tarjeta"), s.FuncionId is null ? s.ComplejoId : null);
            var linea = 0;
            foreach (var seleccion in await tx.CatalogoAsync(compra))
            {
                var articulo = builder.CotizarLinea(seleccion.Linea, seleccion.Producto);
                productos.AddRange(Enumerable.Repeat(new UnidadProducto(linea++, articulo.ProductoId, articulo.Precio), articulo.Cantidad));
            }
        }
        var codigos = Codigos(s.Folios);
        var (resultado, folios) = await EvaluarAsync(tx, s.FuncionId, s.ComplejoId, socioId, boletos, productos, s.Promociones ?? [], codigos, tarjeta, false);
        var revisados = codigos.Select(codigo =>
        {
            var folio = folios.FirstOrDefault(f => f.Codigo == codigo && f.TipoFolio != "Mastercard2x1");
            if (folio is null) return new FolioRevisado(codigo, false, "El folio no existe, ya se usó o venció.", null);
            var promocion = resultado.Promociones.FirstOrDefault(p => p.PromocionId == folio.PromocionId);
            return promocion is null
                ? new FolioRevisado(codigo, false, "El folio es de una promoción que no aplica a esta compra.", folio.PromocionId)
                : new FolioRevisado(codigo, true, null, folio.PromocionId);
        }).ToList();
        return new CotizacionPromociones(resultado.Promociones, resultado.Descuento, resultado.DescuentoDulceria,
            resultado.DescuentoAsientos.Where(d => d.Value > 0).Select(d => new DescuentoAsiento(d.Key, d.Value)).ToList(),
            resultado.Incompatibles, revisados, tarjeta?.Ultimos4);
    }

    /// <summary>
    /// Cobra las promociones elegidas en la orden ya cotizada a precio de lista: el descuento se resta del total y se
    /// guarda aparte (<c>venta.descuento_total</c>). Si alguna ya no aplica completa, la compra se rechaza.
    /// </summary>
    public static async Task<OrdenCotizada> AplicarAsync(ITransaccionOrden tx, Checkout compra, OrdenCotizada orden, int? socioId,
        TarjetaPromocion? tarjeta)
    {
        var elegidas = (compra.Promociones ?? []).Where(p => p.Cantidad > 0).ToArray();
        if (elegidas.Length == 0) return orden;
        if (compra.BeneficioClub is not null)
            throw new ConflictoCompra("Los beneficios del Club y las promociones no se combinan en una misma compra.");
        var posicion = compra.Asientos.Select((b, i) => (b.AsientoId, i)).ToDictionary(x => x.AsientoId, x => x.i);
        var boletos = orden.Boletos.OrderBy(b => posicion[b.AsientoId]).Select(b => new UnidadBoleto(b.AsientoId, b.Precio)).ToList();
        var productos = orden.Productos.SelectMany((p, i) => Enumerable.Repeat(new UnidadProducto(i, p.ProductoId, p.Precio), p.Cantidad)).ToList();
        var (resultado, _) = await EvaluarAsync(tx, compra.FuncionId, compra.ComplejoId, socioId, boletos, productos, elegidas,
            Codigos(compra.Folios), tarjeta, true);
        foreach (var elegida in elegidas)
        {
            var evaluada = resultado.Promociones.FirstOrDefault(p => p.PromocionId == elegida.PromocionId);
            if (evaluada is null) throw new ConflictoCompra("Una de las promociones elegidas ya no está disponible.");
            if (evaluada.Estado != MotorPromociones.Aplicada || evaluada.Cantidad != elegida.Cantidad)
                throw new ConflictoCompra($"La promoción «{evaluada.Nombre}» ya no aplica como la elegiste. {evaluada.Motivo}".Trim());
        }
        var aplicadas = resultado.Promociones.Where(p => p.Estado == MotorPromociones.Aplicada)
            .Select(p => new PromocionAplicada(p.PromocionId, p.Nombre, p.Cantidad, p.Descuento, p.FolioId)).ToList();
        var descuento = Math.Min(resultado.Descuento, orden.Total);
        return orden with
        {
            Total = orden.Total - descuento, Descuento = descuento, DescuentoDulceria = resultado.DescuentoDulceria,
            DescuentoAsientos = resultado.DescuentoAsientos, Promociones = aplicadas,
            Tarjeta = aplicadas.Any(a => resultado.Promociones.First(p => p.PromocionId == a.PromocionId).RequiereTarjeta) ? tarjeta : null
        };
    }

    private static IReadOnlyList<string> Codigos(string[]? folios) =>
        (folios ?? []).Select(f => (f ?? "").Trim().ToUpperInvariant()).Where(f => f.Length is > 0 and <= 30).Distinct().Take(10).ToList();

    private static async Task<(ResultadoPromociones, IReadOnlyList<FolioPromocion>)> EvaluarAsync(ITransaccionOrden tx, int? funcionId, int? complejoId,
        int? socioId, IReadOnlyList<UnidadBoleto> boletos, IReadOnlyList<UnidadProducto> productos, IReadOnlyList<PromocionElegida> elegidas,
        IReadOnlyList<string> codigos, TarjetaPromocion? tarjeta, bool bloquear)
    {
        var contexto = await tx.ContextoPromocionAsync(funcionId, complejoId, socioId)
            ?? throw new ConflictoCompra("La función o el complejo ya no están disponibles.");
        var reglas = await tx.ReglasPromocionAsync(contexto.ComplejoId, contexto.Fecha);
        if (tarjeta is not null && bloquear) await tx.BloquearTarjetaAsync(tarjeta.Huella);
        var usados = await tx.UsosPromocionAsync(reglas, contexto.SocioId, tarjeta?.Huella);
        var folios = await tx.FoliosPromocionAsync(codigos, reglas.Where(r => r.Mastercard).Select(r => r.PromocionId).ToList(), bloquear);
        return (MotorPromociones.Evaluar(reglas, contexto, boletos, productos, elegidas, usados, folios, tarjeta is not null), folios);
    }
}
