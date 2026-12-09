using System.Data.Common;
using Dapper;

namespace Cinepolis.Infrastructure;

internal static class PeriodoClub
{
    internal const string ZonaHoraria = "America/Mexico_City";
    // La elegibilidad de una promoción queda fijada al comprar. Las ventas antiguas
    // sin marca conservan su comportamiento original.
    internal const string VentaConVisita = """
        (NOT EXISTS (SELECT 1 FROM public.detalle_venta_promocion d WHERE d.venta_id=v.venta_id)
         OR EXISTS (SELECT 1 FROM public.pago pg WHERE pg.venta_id=v.venta_id
                    AND pg.respuesta_proveedor->>@CampoVisita = @ValorVisita))
        """;
    public static async Task ActualizarAsync(DbConnection db, DbTransaction tx, int socioId, CancellationToken token)
    {
        var args = new { socioId, Movimiento = "acumulacion", CampoVisita = "promocionSumaVisita", ValorVisita = "true",
            Zona = ZonaHoraria, EstadoVenta = "pagada" };
        await db.ExecuteAsync(new CommandDefinition(
            "SELECT c.socio_id FROM public.cuenta_club c WHERE socio_id=@SocioId FOR UPDATE OF c", args, tx, cancellationToken: token));
        const string sql = $"""
            WITH reloj AS (
                SELECT statement_timestamp() AT TIME ZONE @Zona AS ahora
            ), periodos AS (
                SELECT ahora, make_date(extract(year FROM ahora)::int,
                    CASE WHEN extract(month FROM ahora)<=6 THEN 1 ELSE 7 END,1) AS fecha
                FROM reloj
            ), visitas AS (
                SELECT fecha.instante::date AS dia,min(fecha.instante) AS primera
                FROM public.venta v JOIN public.detalle_puntos dp USING(venta_id) CROSS JOIN periodos p
                LEFT JOIN LATERAL (
                    SELECT min(f.fecha_funcion + f.hora_inicio) AS inicio
                    FROM public.detalle_venta_boleto b JOIN public.asiento a USING(asiento_id)
                    JOIN public.funcion f USING(funcion_id) WHERE b.venta_id=v.venta_id
                ) funcion ON true
                CROSS JOIN LATERAL (SELECT coalesce(funcion.inicio,v.fecha_venta) AS instante) fecha
                WHERE v.socio_id=@SocioId AND v.estado=@EstadoVenta AND dp.tipo_movimiento=@Movimiento AND dp.cantidad_puntos>0
                  AND fecha.instante >= p.fecha - interval '6 months' AND fecha.instante < p.ahora::date + 1
                  AND {VentaConVisita}
                GROUP BY fecha.instante::date
            ), avance AS (
                SELECT concat(extract(year FROM p.fecha),'-',CASE WHEN extract(month FROM p.fecha)=1 THEN 1 ELSE 2 END) AS semestre,
                    count(v.dia) FILTER (WHERE v.dia >= p.fecha)::int AS cantidad,
                    greatest(count(v.dia) FILTER (WHERE v.dia >= p.fecha AND p.ahora - v.primera >= interval '24 hours'),
                             count(v.dia) FILTER (WHERE v.dia < p.fecha AND p.ahora - v.primera >= interval '24 hours')) AS umbral
                FROM periodos p LEFT JOIN visitas v ON true
                GROUP BY p.fecha
            )
            UPDATE public.cuenta_club c SET semestre_actual=a.semestre,visitas_semestre_actual=a.cantidad,nivel_id=nivel.nivel_id
            FROM avance a CROSS JOIN LATERAL (SELECT nivel_id,visitas_min_semestre FROM public.nivel_club
                WHERE visitas_min_semestre <= a.umbral ORDER BY visitas_min_semestre DESC,nivel_id LIMIT 1) n
            JOIN public.cuenta_club socio ON socio.socio_id=@SocioId
            JOIN public.nivel_club nivel_actual ON nivel_actual.nivel_id=socio.nivel_id
            CROSS JOIN LATERAL (SELECT CASE WHEN socio.semestre_actual=a.semestre AND
                nivel_actual.visitas_min_semestre > n.visitas_min_semestre THEN nivel_actual.nivel_id ELSE n.nivel_id END AS nivel_id) nivel
            WHERE c.socio_id=socio.socio_id AND (c.semestre_actual,c.visitas_semestre_actual,c.nivel_id)
                IS DISTINCT FROM (a.semestre,a.cantidad,nivel.nivel_id)
            """;
        await db.ExecuteAsync(new CommandDefinition(sql,args,tx,cancellationToken:token));
    }
}
