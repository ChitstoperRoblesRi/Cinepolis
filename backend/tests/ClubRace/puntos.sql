-- Cuentas independientes del clúster desechable.
ALTER TABLE cuenta_club ADD COLUMN usuario_cc text, ADD COLUMN fecha_nacimiento date,
    ADD COLUMN genero text, ADD COLUMN codigo_postal text, ADD COLUMN telefono text;
ALTER TABLE nivel_club ADD COLUMN nombre_nivel text;
UPDATE nivel_club SET nombre_nivel = 'Nivel QA ' || nivel_id;
INSERT INTO cuenta_club (socio_id,nivel_id,numero_tarjeta,puntos_acumulados,puntos_vencen_fecha,
    visitas_semestre_actual,usuario_cc,nombre,apellidos,correo,fecha_nacimiento)
SELECT id,1,'QA-' || id,saldo,current_date + dias,0,'qa' || id,'Socio','QA',
    'qa' || id || '@example.test',date '1990-01-01'
FROM (VALUES (11,45,30),(12,50,30),(13,50,-1),(14,49,30),(15,50,30),(16,50,30)) s(id,saldo,dias);

INSERT INTO detalle_puntos(venta_id,socio_id,cantidad_puntos,tipo_movimiento)
SELECT NULL,socio_id,puntos_acumulados,'acumulacion' FROM cuenta_club WHERE socio_id BETWEEN 11 AND 16;

CREATE FUNCTION actualizar_saldo_qa() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    UPDATE cuenta_club SET puntos_acumulados = (
        SELECT greatest(0,floor(coalesce(sum(CASE WHEN tipo_movimiento IN ('canje','vencimiento')
            THEN -abs(cantidad_puntos) ELSE abs(cantidad_puntos) END),0)))::int
        FROM detalle_puntos WHERE socio_id=NEW.socio_id
    ) WHERE socio_id=NEW.socio_id;
    RETURN NEW;
END;
$$;
CREATE TRIGGER actualizar_saldo_qa AFTER INSERT ON detalle_puntos FOR EACH ROW EXECUTE FUNCTION actualizar_saldo_qa();
