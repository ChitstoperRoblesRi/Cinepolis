namespace Cinepolis.Application;

/// <summary>Butacas bloqueadas, reservas convertidas y tarifas verificables en una misma transacción.</summary>
public sealed record DisponibilidadCompra(IReadOnlyList<int> Bloqueados, IReadOnlyList<int> Convertidos, IReadOnlyList<Tarifa> Tarifas);
/// <summary>Línea solicitada junto con su presentación vigente en el complejo.</summary>
public sealed record SeleccionCatalogo(ProductoCompra Linea, ProductoDto Producto);
/// <summary>Saldo y condiciones de la cuenta bloqueada para la venta.</summary>
public sealed record SaldoClub(string NumeroTarjeta, int Saldo, decimal Porcentaje, bool Vigente, string Nombre, string Correo);
public sealed record ButacaEntregaVip(int FuncionId, int AsientoId, string Fila, int Columna);
public sealed record OpcionesEntregaVip(bool Habilitada, IReadOnlyList<ButacaEntregaVip> Butacas);

/// <summary>Operaciones disponibles dentro de una única transacción de checkout.</summary>
public interface ITransaccionOrden
{
    Task<bool> PuedeCanjearBoletoAsync(int socioId, OfertaBoletoClub oferta, int unidades);
    Task<Ticket?> RecuperarIntentoAsync(IntentoPago intento, int? socio);
    Task ValidarVipAsync(DestinoVip destino, int complejo, int? socio);
    Task<OpcionesEntregaVip> ConsultarVipAsync(string folio, int complejo, int? socio);
    Task<bool> PuedeCanjearAsync(int socioId, int funcionId, int promocionId, bool lunes);
    Task<int?> CupoPromocionAsync(int socioId, int funcionId, int promocionId, bool lunes);
    /// <summary>Bloquea las butacas en orden y convierte únicamente las reservas del titular.</summary>
    Task<DisponibilidadCompra> TomarReservasAsync(Checkout compra, string conexion, int? socioId);
    /// <summary>Resuelve cada selección en el catálogo correspondiente al complejo de la función.</summary>
    Task<IReadOnlyList<SeleccionCatalogo>> CatalogoAsync(Checkout compra);
    /// <summary>Bloquea la cuenta y consulta su saldo y vigencia.</summary>
    Task<SaldoClub?> ClubAsync(int? socioId);
    /// <summary>
    /// Persiste la venta completa y recupera su comprobante. <paramref name="puntos"/> es el movimiento principal (<paramref name="movimiento"/>: abono, o canje
    /// del total). <paramref name="canjeParcial"/> son los puntos con que se pagó una parte; el resto se cobra con
    /// la forma de pago elegida.
    /// </summary>
    Task<Ticket> GuardarAsync(OrdenCotizada orden, PagoCompra pago, int? socioId, decimal? puntos, string movimiento, decimal canjeParcial = 0m);
}
