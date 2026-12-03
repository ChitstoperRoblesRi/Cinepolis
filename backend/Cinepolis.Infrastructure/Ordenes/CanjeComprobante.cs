using Cinepolis.Application;
using Cinepolis.Domain;
using Dapper;

namespace Cinepolis.Infrastructure;

public sealed class CanjeComprobante(IDbConnectionFactory conexiones) : ICanjeComprobante
{
    public async Task<bool> RegistrarAsync(string folio, int complejo, OperacionComprobante operacion,
        int? asiento, CancellationToken token)
    {
        await using var db = await conexiones.OpenAsync(token);
        await using var tx = await db.BeginTransactionAsync(token);
        var tabla = operacion == OperacionComprobante.Acceder ? "public.acceso_boleto" : "public.entrega_alimentos";
        if (!await db.ExecuteScalarAsync<bool>(new CommandDefinition("SELECT to_regclass(@Tabla) IS NOT NULL",
            new { tabla }, tx, cancellationToken: token)))
            throw new ConflictoCompra("El registro de canjes todavía no está habilitado.");
        var sql = operacion switch
        {
            OperacionComprobante.Preparar => Preparar,
            OperacionComprobante.Entregar => Entregar,
            OperacionComprobante.Acceder => Acceder,
            _ => throw new ArgumentOutOfRangeException(nameof(operacion))
        };
        var cambios = await db.ExecuteAsync(new CommandDefinition(sql,
            new { folio, complejo, asiento, Pagada = "pagada", Activo = "activo" }, tx, cancellationToken: token));
        await tx.CommitAsync(token);
        return cambios == 1;
    }

    private const string Preparar = """
        INSERT INTO public.entrega_alimentos AS e (venta_id, complejo_id, fecha_servicio, enviado_a_preparar_en)
        SELECT v.venta_id, @Complejo, CURRENT_DATE, CURRENT_TIMESTAMP
        FROM public.venta v JOIN public.folio fo USING (venta_id)
        WHERE fo.codigo = @Folio AND v.estado = @Pagada AND v.fecha_venta::date = CURRENT_DATE
          AND EXISTS (SELECT 1 FROM public.detalle_venta_producto p WHERE p.venta_id = v.venta_id)
          AND @Complejo = COALESCE(v.complejo_id, (
              SELECT s.complejo_id FROM public.detalle_venta_boleto b JOIN public.asiento a USING (asiento_id)
              JOIN public.funcion f USING (funcion_id) JOIN public.sala s USING (sala_id)
              WHERE b.venta_id = v.venta_id LIMIT 1))
        FOR SHARE OF v
        ON CONFLICT (venta_id) DO UPDATE SET enviado_a_preparar_en = EXCLUDED.enviado_a_preparar_en
        WHERE e.enviado_a_preparar_en IS NULL AND e.complejo_id = EXCLUDED.complejo_id
          AND e.fecha_servicio = EXCLUDED.fecha_servicio
        """;

    private const string Entregar = """
        UPDATE public.entrega_alimentos e SET entregado_en = CURRENT_TIMESTAMP
        FROM (SELECT v.venta_id FROM public.venta v JOIN public.folio fo USING (venta_id)
              WHERE fo.codigo = @Folio AND v.estado = @Pagada FOR SHARE OF v) confirmada
        WHERE e.venta_id = confirmada.venta_id AND e.complejo_id = @Complejo AND e.fecha_servicio = CURRENT_DATE
          AND e.enviado_a_preparar_en IS NOT NULL AND e.entregado_en IS NULL
        """;

    private const string Acceder = """
        INSERT INTO public.acceso_boleto (detalle_venta_boleto_id)
        SELECT b.detalle_venta_boleto_id FROM public.detalle_venta_boleto b
        JOIN public.venta v USING (venta_id) JOIN public.folio fo USING (venta_id)
        JOIN public.asiento a USING (asiento_id) JOIN public.funcion f USING (funcion_id)
        JOIN public.sala s USING (sala_id)
        WHERE fo.codigo = @Folio AND a.asiento_id = @Asiento
          AND v.estado = @Pagada AND b.estado = @Activo AND f.activa AND s.complejo_id = @Complejo
          AND f.fecha_funcion = CURRENT_DATE AND LOCALTIMESTAMP < f.fecha_funcion + f.hora_termino
              + CASE WHEN f.hora_termino < f.hora_inicio THEN interval '1 day' ELSE interval '0 day' END
        FOR SHARE OF v,b,f
        ON CONFLICT (detalle_venta_boleto_id) DO NOTHING
        """;
}
