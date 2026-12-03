namespace Cinepolis.Application;

public enum OperacionComprobante { Preparar, Entregar, Acceder }

public interface ILectorQr
{
    string Abrir(string codigo);
}

public interface ICanjeComprobante
{
    Task<bool> RegistrarAsync(string folio, int complejo, OperacionComprobante operacion,
        int? asiento, CancellationToken token);
}
