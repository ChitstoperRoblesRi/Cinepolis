namespace Cinepolis.Application;

public sealed record VarianteRefill(int ComplejoId, int ProductoId, int PromocionId, decimal Precio, int[] Opciones)
{
    public VarianteRefill() : this(0,0,0,0,[]) { }
}

public sealed record SolicitudRefill(string FolioOrigen, int ProductoId, int[] Opciones);
public interface IRefillClub
{
    Task<TicketDigital> CanjearAsync(int socio, int complejo, SolicitudRefill solicitud, CancellationToken token);
}
