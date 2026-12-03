-- Propuesta de estructura. No ejecutar sobre cinepolis_vision sin autorización.
BEGIN;
CREATE TABLE public.entrega_alimentos (
    venta_id integer PRIMARY KEY REFERENCES public.venta(venta_id),
    complejo_id integer NOT NULL REFERENCES public.complejo(complejo_id),
    fecha_servicio date NOT NULL,
    enviado_a_preparar_en timestamptz,
    entregado_en timestamptz,
    CHECK (entregado_en IS NULL OR
        (enviado_a_preparar_en IS NOT NULL AND entregado_en >= enviado_a_preparar_en))
);
CREATE TABLE public.acceso_boleto (
    detalle_venta_boleto_id integer PRIMARY KEY
        REFERENCES public.detalle_venta_boleto(detalle_venta_boleto_id),
    validado_en timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);
COMMIT;
