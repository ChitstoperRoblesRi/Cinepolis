-- Solo tras http-club.cjs en la base de prueba del lunes.
DO $$
BEGIN
    IF (SELECT visitas_semestre_actual FROM cuenta_club WHERE socio_id=1) IS DISTINCT FROM 17
       OR (SELECT count(*) FROM pago WHERE respuesta_proveedor->>'promocionSumaVisita'='true') <> 2
       OR (SELECT count(*) FROM detalle_venta_promocion d JOIN pago p USING(venta_id)
           WHERE d.promocion_id IN (2,5) AND p.respuesta_proveedor->>'promocionSumaVisita'='true') <> 2 THEN
        RAISE EXCEPTION 'Se esperaba una sola visita por las dos promociones participantes del mismo día.';
    END IF;
    IF EXISTS(SELECT 1 FROM detalle_venta_promocion JOIN folio USING(venta_id)
              WHERE codigo='WEB-'||repeat('B',40))
       OR (SELECT count(*) FROM pago pg JOIN detalle_venta_promocion d USING(venta_id)
           JOIN folio origen ON origen.venta_id::text=pg.referencia_proveedor
           WHERE pg.proveedor='SimulacionRefill' AND pg.estado='aprobado' AND pg.monto=20
             AND d.promocion_id=6 AND origen.codigo='WEB-'||repeat('B',40)) <> 3
       OR (SELECT count(*) FROM pago pg JOIN detalle_venta_producto dp USING(venta_id)
           JOIN personalizacion_venta pv ON pv.detalle_venta_producto_id=dp.detalle_producto_id
           WHERE pg.proveedor='SimulacionRefill' AND pv.opcion_id=41 AND pv.cantidad=1) <> 2 THEN
        RAISE EXCEPTION 'Debe registrarse un cargo por unidad autorizada, con su presentación y sin alterar el origen.';
    END IF;
END $$;
