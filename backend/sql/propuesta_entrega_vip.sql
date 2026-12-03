-- Propuesta para revisión. La aplicación no ejecuta este script.
BEGIN;
CREATE TABLE public.entrega_vip (
    venta_id integer PRIMARY KEY REFERENCES public.venta(venta_id),
    folio_origen varchar(100) NOT NULL REFERENCES public.folio(codigo),
    funcion_id integer NOT NULL REFERENCES public.funcion(funcion_id),
    asiento_id integer NOT NULL REFERENCES public.asiento(asiento_id)
);
COMMIT;
