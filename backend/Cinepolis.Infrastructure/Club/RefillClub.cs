using Cinepolis.Application;
using Cinepolis.Domain;
using Dapper;

namespace Cinepolis.Infrastructure;

public sealed class RefillClub(IDbConnectionFactory conexiones, IReadOnlyList<VarianteRefill> ofertas,
    IGeneradorQr qr) : IRefillClub
{
    public async Task<TicketDigital> CanjearAsync(int socio, int complejo, SolicitudRefill solicitud, CancellationToken token)
    {
        var candidatas = ofertas.Where(o => o.ComplejoId == complejo && o.ProductoId == solicitud.ProductoId &&
            o.Opciones.Order().SequenceEqual(solicitud.Opciones.Order())).ToArray();
        if (candidatas.Length != 1 || candidatas[0].Precio <= 0 || candidatas[0].PromocionId <= 0)
            throw new ConflictoCompra("Presentación sin refill habilitado.");
        var oferta = candidatas[0];
        await using var db = await conexiones.OpenAsync(token);
        await using var tx = await db.BeginTransactionAsync(token);
        await PeriodoClub.ActualizarAsync(db, tx, socio, token);
        var folio = FolioCompra.Crear().Valor;
        var args = new { socio, complejo, solicitud.FolioOrigen, oferta.ProductoId, oferta.PromocionId,
            opciones = oferta.Opciones.Order().ToArray(), oferta.Precio, folio, pagada="pagada",combo="combo",
            beneficio="beneficio_nivel", minimo=12, medio="Tarjeta", canal="Dulcería", proveedor="SimulacionRefill",
            aprobado="aprobado", tipoFolio="Compra", uso="alimentos" };
        var origen = await db.QuerySingleOrDefaultAsync<int?>(new CommandDefinition("""
            SELECT v.venta_id FROM public.venta v JOIN public.folio f USING(venta_id)
            JOIN public.cuenta_club c ON c.socio_id=@socio JOIN public.nivel_club n USING(nivel_id)
            JOIN public.promocion p ON p.promocion_id=@PromocionId
            WHERE f.codigo=@FolioOrigen AND v.socio_id=@socio AND v.estado=@pagada AND v.fecha_venta::date=CURRENT_DATE
              AND n.visitas_min_semestre>=@minimo AND p.tipo_promocion=@beneficio
              AND p.activo AND (p.nivel_id IS NULL OR (SELECT r.visitas_min_semestre FROM public.nivel_club r WHERE r.nivel_id = p.nivel_id) <= n.visitas_min_semestre)
              AND CURRENT_DATE>=p.fecha_inicio_vigencia AND (p.fecha_fin_vigencia IS NULL OR CURRENT_DATE<=p.fecha_fin_vigencia)
              AND (p.aplica_todos OR EXISTS(SELECT 1 FROM public.promocion_complejo pc WHERE pc.promocion_id=p.promocion_id AND pc.complejo_id=@complejo))
              AND coalesce(v.complejo_id,(SELECT s.complejo_id FROM public.detalle_venta_boleto b JOIN public.asiento a USING(asiento_id)
                   JOIN public.funcion fn USING(funcion_id) JOIN public.sala s USING(sala_id) WHERE b.venta_id=v.venta_id LIMIT 1))=@complejo
              AND EXISTS(SELECT 1 FROM public.detalle_catalogo d JOIN public.catalogo_complejo cc USING(catalogo_id)
                  WHERE cc.complejo_id=@complejo AND d.producto_id=@ProductoId AND d.disponibilidad
                    AND NOT EXISTS (SELECT 1 FROM unnest(@opciones) AS elegida(id) WHERE NOT EXISTS (
                        SELECT 1 FROM public.disponibilidad_modificador m JOIN public.modificador_opcion o USING(opcion_id)
                        JOIN public.modificador_regla r USING(regla_id)
                        WHERE m.catalogo_id=d.catalogo_id AND m.opcion_id=elegida.id AND m.activo AND r.producto_id=d.producto_id)))
              AND NOT EXISTS (SELECT 1 FROM public.pago pg WHERE pg.venta_id=v.venta_id AND pg.proveedor=@proveedor)
              AND coalesce((SELECT sum(d.cantidad) FROM public.detalle_venta_producto d JOIN public.producto_dulceria prod USING(producto_id)
                  WHERE d.venta_id=v.venta_id AND prod.producto_id=@ProductoId AND prod.estructura<>@combo
                    AND ARRAY(SELECT pv.opcion_id FROM public.personalizacion_venta pv WHERE pv.detalle_venta_producto_id=d.detalle_producto_id
                              ORDER BY pv.opcion_id)=@opciones),0)
                  > (SELECT count(*) FROM public.pago pg JOIN public.detalle_venta_producto usado USING(venta_id)
                     WHERE pg.proveedor=@proveedor AND pg.referencia_proveedor=v.venta_id::text
                       AND usado.producto_id=@ProductoId AND ARRAY(SELECT pv.opcion_id FROM public.personalizacion_venta pv
                         WHERE pv.detalle_venta_producto_id=usado.detalle_producto_id ORDER BY pv.opcion_id)=@opciones)
            FOR UPDATE OF v
            """,args,tx,cancellationToken:token));
        if (origen == null) throw new ConflictoCompra("Ticket, presentación o cupo de refill no disponible.");
        var registro = new DynamicParameters(args);
        registro.Add("origen", origen.Value);
        await db.ExecuteAsync(new CommandDefinition("""
            WITH venta AS (
                INSERT INTO public.venta(importe_total,cargo_servicio,forma_pago,tipo_venta,socio_id,complejo_id)
                VALUES (@Precio,0,@medio,@canal,@socio,@complejo) RETURNING venta_id
            ), producto AS (
                INSERT INTO public.detalle_venta_producto(venta_id,producto_id,cantidad,precio_unitario)
                SELECT venta_id,@ProductoId,1,@Precio FROM venta RETURNING detalle_producto_id
            ), opciones AS (
                INSERT INTO public.personalizacion_venta(detalle_venta_producto_id,opcion_id,cantidad)
                SELECT detalle_producto_id,id,1 FROM producto CROSS JOIN unnest(@opciones) id
            ), pago AS (
                INSERT INTO public.pago(venta_id,proveedor,referencia_proveedor,monto,estado)
                SELECT venta_id,@proveedor,CAST(@origen AS text),@Precio,@aprobado FROM venta
            ), promocion AS (
                INSERT INTO public.detalle_venta_promocion(venta_id,promocion_id,cantidad) SELECT venta_id,@PromocionId,1 FROM venta
            )
            INSERT INTO public.folio(codigo,tipo_folio,tipo_uso,venta_id,socio_id) SELECT @folio,@tipoFolio,@uso,venta_id,@socio FROM venta
            """,registro,tx,cancellationToken:token));
        var ticket = await OrdenRepository.Consultar(db,tx,folio,socio,token) ?? throw new InvalidOperationException("Falta el ticket de refill.");
        var result = new TicketDigital(ticket,qr.Generar(folio));
        await tx.CommitAsync(token);
        return result;
    }
}
