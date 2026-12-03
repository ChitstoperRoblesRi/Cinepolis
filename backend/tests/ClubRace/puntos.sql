-- Cuentas independientes del clúster desechable. El fixture no simula disparadores de saldo.
ALTER TABLE cuenta_club ADD COLUMN usuario_cc text, ADD COLUMN nombre text,
    ADD COLUMN apellidos text, ADD COLUMN correo text, ADD COLUMN fecha_nacimiento date;
ALTER TABLE nivel_club ADD COLUMN nombre_nivel text;
UPDATE nivel_club SET nombre_nivel = 'Nivel QA ' || nivel_id;
INSERT INTO cuenta_club (socio_id,nivel_id,numero_tarjeta,puntos_acumulados,puntos_vencen_fecha,
    visitas_semestre_actual,usuario_cc,nombre,apellidos,correo,fecha_nacimiento)
SELECT id,1,'QA-' || id,saldo,current_date + dias,0,'qa' || id,'Socio','QA',
    'qa' || id || '@example.test',date '1990-01-01'
FROM (VALUES (11,45,30),(12,50,30),(13,50,-1),(14,49,30),(15,50,30),(16,50,30)) s(id,saldo,dias);
