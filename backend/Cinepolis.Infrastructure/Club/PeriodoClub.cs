using System.Data.Common;
using Dapper;

namespace Cinepolis.Infrastructure;

internal static class PeriodoClub
{
    // La elegibilidad de una promoción queda fijada al comprar. Las ventas antiguas
    // sin marca conservan su comportamiento original.
    internal const string VentaConVisita = """
        (NOT EXISTS (SELECT 1 FROM public.detalle_venta_promocion d WHERE d.venta_id=v.venta_id)
         OR EXISTS (SELECT 1 FROM public.pago pg WHERE pg.venta_id=v.venta_id
                    AND pg.respuesta_proveedor->>@CampoVisita = @ValorVisita))
        """;
    public static async Task ActualizarAsync(DbConnection db, DbTransaction tx, int socioId, CancellationToken token)
    {
        var args = new { socioId, Movimiento = "acumulacion", CampoVisita = "promocionSumaVisita", ValorVisita = "true" };
        await db.ExecuteAsync(new CommandDefinition(
            "SELECT c.socio_id FROM public.cuenta_club c WHERE socio_id=@SocioId FOR UPDATE OF c", args, tx, cancellationToken: token));
        const string sql = $"""
            WITH inicio AS (
                SELECT make_date(extract(year FROM CURRENT_DATE)::int,
                    CASE WHEN extract(month FROM CURRENT_DATE)<=6 THEN 1 ELSE 7 END,1) AS fecha
            ), periodos AS (
                SELECT fecha,concat(extract(year FROM fecha),'-',CASE WHEN extract(month FROM fecha)=1 THEN 1 ELSE 2 END) AS actual,
                    concat(extract(year FROM fecha - interval '6 months'),'-',CASE WHEN extract(month FROM fecha)=1 THEN 2 ELSE 1 END) AS previo
                FROM inicio
            ), visitas AS (
                SELECT v.fecha_venta::date AS dia,min(v.fecha_venta) AS primera
                FROM public.venta v JOIN public.detalle_puntos dp USING(venta_id) CROSS JOIN periodos p
                WHERE v.socio_id=@SocioId AND dp.tipo_movimiento=@Movimiento AND dp.cantidad_puntos>0
                  AND v.fecha_venta >= p.fecha - interval '6 months'
                  AND {VentaConVisita}
                GROUP BY v.fecha_venta::date
            ), avance AS (
                SELECT c.socio_id,p.actual,
                    CASE WHEN c.semestre_actual=p.actual THEN c.visitas_semestre_actual ELSE 0 END AS cantidad,
                    greatest(
                        CASE WHEN c.semestre_actual=p.actual THEN n.visitas_min_semestre ELSE 0 END,
                        CASE WHEN c.semestre_actual IN (p.actual,p.previo) THEN c.visitas_semestre_actual -
                            (SELECT count(*) FROM visitas WHERE primera > LOCALTIMESTAMP - interval '24 hours'
                             AND (dia >= p.fecha)=(c.semestre_actual=p.actual)) ELSE 0 END,
                        (SELECT count(*) FROM visitas WHERE dia < p.fecha AND primera <= LOCALTIMESTAMP - interval '24 hours')
                    ) AS umbral
                FROM public.cuenta_club c JOIN public.nivel_club n USING(nivel_id) CROSS JOIN periodos p
                WHERE c.socio_id=@SocioId
            )
            UPDATE public.cuenta_club c SET semestre_actual=a.actual,visitas_semestre_actual=a.cantidad,nivel_id=n.nivel_id
            FROM avance a CROSS JOIN LATERAL (SELECT nivel_id FROM public.nivel_club
                WHERE visitas_min_semestre <= a.umbral ORDER BY visitas_min_semestre DESC,nivel_id LIMIT 1) n
            WHERE c.socio_id=a.socio_id AND (c.semestre_actual,c.visitas_semestre_actual,c.nivel_id)
                IS DISTINCT FROM (a.actual,a.cantidad,n.nivel_id)
            """;
        await db.ExecuteAsync(new CommandDefinition(sql,args,tx,cancellationToken:token));
    }
}
