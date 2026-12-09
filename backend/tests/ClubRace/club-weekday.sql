alter table cuenta_club add column fecha_registro date default current_date-30,
    add column fecha_nacimiento date default (current_date-interval '25 years');
update cuenta_club set semestre_actual=concat(extract(year from current_date),'-',case when extract(month from current_date)<=6 then 1 else 2 end),
    visitas_semestre_actual=16,nivel_id=2 where socio_id=1;
with previas as (
    insert into venta(socio_id,fecha_venta) select 1, current_date-i from generate_series(1,16) i returning venta_id
)
insert into detalle_puntos select venta_id,1,1,'acumulacion' from previas;
insert into promocion values(2,'combo',current_date,current_date,null,true),(3,'2x1',current_date,current_date,null,true),
    (4,'2x1',current_date,current_date,null,true),(5,'precio_especial',current_date,current_date,null,true);
insert into producto_dulceria values(3,'Combo QA dos refrescos Jumbo y palomitas mantequilla',1,'simple',null,null,'QA-COMBO');
insert into detalle_catalogo values(1,3,120,true);
insert into promocion values(6,'beneficio_nivel',current_date,current_date,null,true);
insert into producto_dulceria values(4,'Refresco grande QA',1,'simple',null,null,'QA-REFRESCO');
insert into detalle_catalogo values(1,4,70,true);
with v as (insert into venta(socio_id,complejo_id,fecha_venta,importe_total) values(1,1,localtimestamp,70) returning venta_id),
     d as (insert into detalle_venta_producto(venta_id,producto_id,cantidad,precio_unitario) select venta_id,4,1,70 from v)
insert into folio(codigo,venta_id,socio_id) select 'WEB-'||repeat('B',40),venta_id,1 from v;
insert into modificador_regla(regla_id,producto_id,tipo_modificador) values(1,4,'size');
insert into modificador_opcion(opcion_id,nombre_opcion,regla_id) values(41,'Variante QA',1),(42,'Agotada QA',1);
insert into disponibilidad_modificador values(41,1,true,0),(42,1,false,0);
with lineas as (
    insert into detalle_venta_producto(venta_id,producto_id,cantidad,precio_unitario)
    select venta_id,4,cantidad,70 from folio cross join (values (2),(1)) x(cantidad)
    where codigo='WEB-'||repeat('B',40) returning detalle_producto_id,cantidad
)
insert into personalizacion_venta select detalle_producto_id,case cantidad when 2 then 41 else 42 end,cantidad from lineas;
update venta set importe_total=280 where venta_id=(select venta_id from folio where codigo='WEB-'||repeat('B',40));
