using Cinepolis.Domain;

namespace Cinepolis.Application;

public sealed record PoliticaPago(bool PermitirSimulacion);
public sealed record IntentoPago(string Clave, string Huella);

/// <summary>Comprobante y contenido protegido que representa el folio en el QR.</summary>
public sealed record TicketDigital(Ticket Ticket, string QrPayload)
{
    public string Folio => Ticket.Orden.Folio;
    public string ValidacionQr => QrPayload;
}

/// <summary>Protege el identificador de venta para su representación como código QR.</summary>
public interface IGeneradorQr
{
    /// <summary>Emite un payload autenticado para el folio.</summary>
    string Generar(string folio);
}

/// <summary>Publica los asientos vendidos después de confirmar la orden.</summary>
public interface INotificadorVenta
{
    /// <summary>Comunica una venta confirmada a las salas correspondientes.</summary>
    Task PublicarAsync(Ticket ticket);
}

/// <summary>Coordina la publicación de ventas y la recuperación de comprobantes.</summary>
public sealed class ServicioOrdenes(IOrdenRepository ordenes, IGeneradorQr qr, INotificadorVenta notificador,
    IUnitOfWork unidad, OrdenCompraBuilder builder, PoliticaPago pagos, CanjeClub beneficios)
{
    /// <summary>Confirma la venta antes de notificar los asientos.</summary>
    public Task<TicketDigital> ComprarAsync(Checkout compra, string conexion, int? socioId, CancellationToken token)
        => ComprarAsync(compra, () => conexion, socioId, token, null);

    public async Task<TicketDigital> ComprarAsync(Checkout compra, Func<string> conexion, int? socioId, CancellationToken token, Guid? clave,
        TarjetaPromocion? tarjeta = null)
    {
        if (!compra.Pago.AceptaTerminos)
            throw new ConflictoCompra("Acepta los términos para continuar.");
        if (compra.Pago.FormaPago != "Puntos" && !pagos.PermitirSimulacion)
            throw new ConflictoCompra("El cobro externo no está habilitado. No se ha registrado la venta.");
        // La aceptación se valida en cada petición y no cambia la identidad de un intento ya guardado.
        var compraParaHuella = compra with { Pago = compra.Pago with { AceptaTerminos = false } };
        var intento = clave.HasValue ? new IntentoPago(clave.Value.ToString("N"),
            Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(
                System.Text.Json.JsonSerializer.SerializeToUtf8Bytes(new { socioId, compra = compraParaHuella })))) : null;
        var (digital, nueva) = await unidad.EjecutarAsync(async tx =>
        {
            if (intento != null && await tx.RecuperarIntentoAsync(intento, socioId) is Ticket previa)
                return (builder.Emitir(previa), false);
            return (await ConfirmarAsync(tx, compra, conexion(), socioId, intento, tarjeta), true);
        }, token);
        if (nueva && digital.Ticket.Boletos.Count > 0) await notificador.PublicarAsync(digital.Ticket);
        return digital;
    }

    private async Task<TicketDigital> ConfirmarAsync(ITransaccionOrden tx, Checkout compra, string conexion, int? socioId, IntentoPago? intento,
        TarjetaPromocion? tarjetaPromocion)
    {
        if (compra.EntregaVip is {} destino)
        {
            if (compra.Asientos.Length != 0 || compra.FuncionId != null || compra.ComplejoId is not int complejo || compra.Productos.Length == 0)
                throw new ConflictoCompra("El destino VIP con boleto previo solo aplica a pedidos de alimentos.");
            await tx.ValidarVipAsync(destino, complejo, socioId);
        }
        var disponibilidad = compra.Asientos.Length == 0 ? new DisponibilidadCompra([], [], []) : await tx.TomarReservasAsync(compra, conexion, socioId);
        var preparacion = builder.Iniciar(compra, disponibilidad.Bloqueados, disponibilidad.Convertidos);
        preparacion.ConBoletos(disponibilidad.Tarifas);
        foreach (var seleccion in await tx.CatalogoAsync(compra))
            preparacion.AgregarProducto(seleccion.Linea, seleccion.Producto);
        var orden = preparacion.Construir() with { EntregaVip = compra.EntregaVip, Intento = intento };

        var club = await tx.ClubAsync(socioId);
        orden = await beneficios.AplicarAsync(tx, compra, orden, socioId);
        // Primero las promociones (la cuenta del socio ya está bloqueada: el cupo no se rebasa); los puntos pagan lo que queda.
        if ((compra.Promociones ?? []).Any(p => p.Cantidad > 0))
        {
            orden = await PromocionesCompra.AplicarAsync(tx, compra, orden, socioId, tarjetaPromocion);
            if (compra.Pago.TotalEsperado is decimal esperado && esperado != orden.Total)
                throw new ConflictoCompra("El precio cambió. Revisa tus promociones antes de confirmar.");
        }
        var canje = compra.Pago.FormaPago == "Puntos";
        if (compra.Pago.TarjetaClub is string tarjeta && tarjeta != club?.NumeroTarjeta)
            throw new ConflictoCompra("Inicia sesión con la cuenta titular de la tarjeta Club.");
        if (canje && (club is null || !club.Vigente || club.Saldo < orden.Total))
            throw new ConflictoCompra("El saldo vigente de Club no cubre el total de la compra.");
        if (!canje && orden.Tarjeta is { } validada && compra.Pago.TarjetaPagoUltimos4 is string ultimos4 && ultimos4 != validada.Ultimos4)
            throw new ConflictoCompra("Para conservar la promoción, elige la Mastercard validada.");
        var (parcial, servicioCubierto) = canje ? (0m, 0m) : PuntosParciales(compra.Pago, orden, club);

        // Se abonan puntos por lo pagado con dinero (boletos, lentes y alimentos; el cargo por servicio no abona).
        decimal? puntos = club is null ? null : canje ? orden.Total :
            decimal.Round(Math.Max(0m, orden.Subtotal + orden.CargoExtra - orden.Descuento - parcial + servicioCubierto)
                * club.Porcentaje / 100, 2, MidpointRounding.AwayFromZero);
        var pago = club is null ? compra.Pago : compra.Pago with { Nombre = club.Nombre, Correo = club.Correo };
        var ticket = await tx.GuardarAsync(orden, pago, socioId, puntos, canje ? "canje" : "acumulacion", parcial);
        return builder.Emitir(ticket);
    }

    /// <summary>
    /// Puntos aplicados al precio descontado, servicio y lentes de los boletos elegidos y al importe indicado de alimentos.
    /// Se devuelve el servicio cubierto para excluirlo de la base de acumulación.
    /// </summary>
    internal static (decimal Total, decimal Servicio) PuntosParciales(PagoCompra pago, OrdenCotizada orden, SaldoClub? club)
    {
        var asientos = (pago.PuntosAsientos ?? []).Distinct().ToArray();
        var dulceria = pago.PuntosDulceria ?? 0m;
        if (asientos.Length == 0 && dulceria == 0m) return (0m, 0m);
        if (club is null) throw new ConflictoCompra("Inicia sesión con tu cuenta Club para pagar con puntos.");
        var boletos = orden.Boletos.ToDictionary(b => b.AsientoId);
        if (asientos.Any(id => !boletos.ContainsKey(id)))
            throw new ConflictoCompra("Solo puedes pagar con puntos los boletos de esta compra.");
        var importeAlimentos = orden.Productos.Sum(p => p.Cantidad * p.Precio) - orden.DescuentoDulceria;
        if (dulceria < 0m || dulceria > importeAlimentos || dulceria != decimal.Round(dulceria, 2))
            throw new ConflictoCompra("Los puntos para alimentos no pueden superar su importe.");
        var servicio = asientos.Sum(id => boletos[id].Cargo);
        var total = asientos.Sum(id => Math.Max(0m, boletos[id].Precio - orden.DescuentoAsientos.GetValueOrDefault(id)) + boletos[id].Lentes)
            + servicio + dulceria;
        if (!club.Vigente || club.Saldo < total)
            throw new ConflictoCompra("El saldo vigente de Club no cubre los puntos elegidos.");
        return (total, servicio);
    }

    /// <summary>Lista los folios del titular.</summary>
    public Task<IEnumerable<string>> FoliosAsync(int socioId, CancellationToken token) => ordenes.FoliosAsync(socioId, token);

    /// <summary>Recupera un comprobante y vuelve a proteger su folio.</summary>
    public async Task<TicketDigital?> LeerAsync(string folio, int? socioId, CancellationToken token)
    {
        var ticket = await ordenes.LeerAsync(folio, socioId, token);
        return ticket is null ? null : new(ticket, qr.Generar(folio));
    }
}

/// <summary>Verifica la estructura de las líneas antes del checkout.</summary>
public static class ValidadorCheckout
{
    public const int MaxAsientos = 10;
    /// <summary>Exige líneas válidas y una sola aparición de cada asiento.</summary>
    public static bool ModalidadValida(Checkout compra) => compra.Asientos.Length > 0
        ? compra.Asientos.Length <= MaxAsientos && compra.FuncionId > 0 && !string.IsNullOrWhiteSpace(compra.TokenReserva)
        : compra.FuncionId is null && compra.Productos.Length > 0 && compra.ComplejoId > 0;

    public static bool LineasValidas(Checkout compra) => ModalidadValida(compra) && compra.Asientos.All(b => b is not null)
        && compra.Productos.All(p => p is not null)
        && compra.Asientos.DistinctBy(b => b.AsientoId).Count() == compra.Asientos.Length;
}
