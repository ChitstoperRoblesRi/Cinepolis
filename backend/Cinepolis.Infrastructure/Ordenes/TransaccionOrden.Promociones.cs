using Cinepolis.Application;
using Cinepolis.Domain;
using Dapper;

namespace Cinepolis.Infrastructure;

/// <summary>Lecturas de promociones, cupos y folios dentro de la transacción de cotización o de compra (contrato v1).</summary>
internal sealed partial class TransaccionOrden
{
    private const string Mastercard = "Mastercard2x1";

    private sealed class FilaFuncion
    {
        public DateOnly Fecha { get; set; }
        public TimeOnly Hora { get; set; }
        public string? TipoSala { get; set; }
        public int? FormatoId { get; set; }
        public int ComplejoId { get; set; }
    }

    public async Task<ContextoPromocion?> ContextoPromocionAsync(int? funcionId, int? complejoId, int? socioId)
    {
        var fila = funcionId is int funcion
            ? await db.QuerySingleOrDefaultAsync<FilaFuncion>(Cmd("""
                SELECT f.fecha_funcion AS fecha, f.hora_inicio AS hora, s.tipo_sala, f.formato_id, s.complejo_id
                FROM public.funcion f JOIN public.sala s USING (sala_id) WHERE f.funcion_id = @Funcion
                """, new { funcion }))
            : await db.QuerySingleOrDefaultAsync<FilaFuncion>(Cmd("""
                SELECT CURRENT_DATE AS fecha, date_trunc('minute', LOCALTIME)::time AS hora, c.complejo_id
                FROM public.complejo c WHERE c.complejo_id = @ComplejoId
                """, new { complejoId }));
        if (fila is null) return null;
        int? visitas = socioId is null ? null : await db.QuerySingleOrDefaultAsync<int?>(Cmd("""
            SELECT n.visitas_min_semestre FROM public.cuenta_club c JOIN public.nivel_club n USING (nivel_id) WHERE c.socio_id = @SocioId
            """, new { socioId }));
        return new ContextoPromocion(fila.Fecha, fila.Hora, fila.TipoSala, fila.FormatoId, fila.ComplejoId, visitas is null ? null : socioId, visitas);
    }

    private sealed class FilaRegla
    {
        public int PromocionId { get; set; }
        public string Nombre { get; set; } = "";
        public string Tipo { get; set; } = "";
        public string? Descripcion { get; set; }
        public string? Restricciones { get; set; }
        public int? NivelId { get; set; }
        public string? NivelNombre { get; set; }
        public int? NivelVisitasMin { get; set; }
        public string AplicaA { get; set; } = "boletos";
        public string? Beneficio { get; set; }
        public decimal? Valor { get; set; }
        public int? ProductoRegaloId { get; set; }
        public string? ProductoRegaloNombre { get; set; }
        public short[]? Dias { get; set; }
        public string[]? TiposSala { get; set; }
        public int[] Formatos { get; set; } = [];
        public TimeOnly? HoraMin { get; set; }
        public TimeOnly? HoraMax { get; set; }
        public short? BoletosMin { get; set; }
        public short? BoletosMax { get; set; }
        public int? Cupo { get; set; }
        public string? PeriodoCupo { get; set; }
        public bool Acumulable { get; set; }
        public bool RequiereFolio { get; set; }
        public bool Mastercard { get; set; }
    }

    public async Task<IReadOnlyList<ReglaPromocion>> ReglasPromocionAsync(int complejoId, DateOnly fecha) =>
        (await db.QueryAsync<FilaRegla>(Cmd("""
            SELECT p.promocion_id, p.nombre_promocion AS nombre, p.tipo_promocion AS tipo, p.descripcion, p.restricciones,
                p.nivel_id, n.nombre_nivel AS nivel_nombre, n.visitas_min_semestre AS nivel_visitas_min,
                p.aplica_a, p.tipo_beneficio AS beneficio, p.valor, p.producto_regalo_id, pr.nombre_producto AS producto_regalo_nombre,
                p.dias_semana AS dias, p.tipos_sala,
                coalesce((SELECT array_agg(pf.formato_id ORDER BY pf.formato_id) FROM public.promocion_formato pf
                    WHERE pf.promocion_id = p.promocion_id), '{}'::int[]) AS formatos,
                p.hora_inicio_min AS hora_min, p.hora_inicio_max AS hora_max, p.boletos_min, p.boletos_max,
                p.cupo_por_socio AS cupo, p.periodo_cupo, p.acumulable, p.requiere_folio,
                EXISTS (SELECT 1 FROM public.folio f WHERE f.promocion_id = p.promocion_id AND f.tipo_folio = @Mastercard
                    AND f.estado = @Activo AND (f.fecha_vencimiento IS NULL OR f.fecha_vencimiento >= CURRENT_DATE)
                    AND (f.usos_max IS NULL OR f.usos < f.usos_max)) AS mastercard
            FROM public.promocion p
            LEFT JOIN public.nivel_club n ON n.nivel_id = p.nivel_id
            LEFT JOIN public.producto_dulceria pr ON pr.producto_id = p.producto_regalo_id
            WHERE p.activo AND p.aplica_en_linea
              AND p.fecha_inicio_vigencia <= @Fecha AND (p.fecha_fin_vigencia IS NULL OR p.fecha_fin_vigencia >= @Fecha)
              AND (p.fecha_fin_vigencia IS NULL OR p.fecha_fin_vigencia >= CURRENT_DATE)
              AND (p.aplica_todos OR EXISTS (SELECT 1 FROM public.promocion_complejo pc
                  WHERE pc.promocion_id = p.promocion_id AND pc.complejo_id = @ComplejoId))
            ORDER BY p.promocion_id
            """, new { complejoId, fecha, Mastercard, Activo = "activo" })))
        .Select(f => new ReglaPromocion(f.PromocionId, f.Nombre, f.Tipo, f.Descripcion, f.Restricciones, f.NivelId, f.NivelNombre,
            f.NivelVisitasMin, f.AplicaA, f.Beneficio, f.Valor, f.ProductoRegaloId, f.ProductoRegaloNombre, f.Dias, f.TiposSala, f.Formatos,
            f.HoraMin, f.HoraMax, f.BoletosMin, f.BoletosMax, f.Cupo, f.PeriodoCupo, f.Acumulable, f.RequiereFolio, f.Mastercard))
        .ToList();

    private sealed record FilaUso(int PromocionId, int Usos);

    public async Task<IReadOnlyDictionary<int, int>> UsosPromocionAsync(IReadOnlyList<ReglaPromocion> reglas, int? socioId, string? huellaTarjeta)
    {
        var ids = reglas.Where(r => r.Cupo is not null).Select(r => r.PromocionId).ToArray();
        if (ids.Length == 0 || (socioId is null && huellaTarjeta is null)) return new Dictionary<int, int>();
        var mastercard = reglas.Where(r => r.Mastercard).Select(r => r.PromocionId).ToArray();
        // El periodo empieza hoy, el lunes, el día 1, el 1 de enero o de julio, o al inicio de la vigencia.
        var filas = await db.QueryAsync<FilaUso>(Cmd("""
            SELECT d.promocion_id, coalesce(sum(d.cantidad), 0)::integer AS usos
            FROM public.detalle_venta_promocion d JOIN public.venta v USING (venta_id) JOIN public.promocion p USING (promocion_id)
            WHERE d.promocion_id = ANY(@Ids) AND v.estado = @Pagada
              AND CASE WHEN CAST(@Huella AS text) IS NOT NULL AND d.promocion_id = ANY(@Mastercard)
                    THEN EXISTS (SELECT 1 FROM public.pago pg WHERE pg.venta_id = v.venta_id
                        AND pg.respuesta_proveedor ->> @CampoHuella = CAST(@Huella AS text))
                    ELSE v.socio_id = CAST(@SocioId AS integer) END
              AND v.fecha_venta >= CASE p.periodo_cupo
                    WHEN 'dia' THEN CURRENT_DATE
                    WHEN 'semana' THEN date_trunc('week', CURRENT_DATE)::date
                    WHEN 'mes' THEN date_trunc('month', CURRENT_DATE)::date
                    WHEN 'semestre' THEN make_date(extract(year FROM CURRENT_DATE)::int,
                        CASE WHEN extract(month FROM CURRENT_DATE) <= 6 THEN 1 ELSE 7 END, 1)
                    ELSE p.fecha_inicio_vigencia END
            GROUP BY d.promocion_id
            """, new { ids, mastercard, Huella = huellaTarjeta, socioId, Pagada = "pagada", CampoHuella = CampoHuellaTarjeta }));
        return filas.ToDictionary(f => f.PromocionId, f => f.Usos);
    }

    private sealed class FilaFolio
    {
        public int FolioId { get; set; }
        public string Codigo { get; set; } = "";
        public int PromocionId { get; set; }
        public string TipoFolio { get; set; } = "";
        public string TipoUso { get; set; } = "";
        public int? UsosRestantes { get; set; }
    }

    public async Task<IReadOnlyList<FolioPromocion>> FoliosPromocionAsync(IReadOnlyList<string> codigos, IReadOnlyList<int> promocionesMastercard,
        bool bloquear)
    {
        if (codigos.Count == 0 && promocionesMastercard.Count == 0) return [];
        // Nunca los comprobantes de compra de la web ('Compra' o 'WEB-…'): solo los cupones que da de alta gestión.
        var sql = $"""
            SELECT f.folio_id, f.codigo, f.promocion_id, f.tipo_folio, f.tipo_uso,
                CASE WHEN f.usos_max IS NULL THEN NULL ELSE f.usos_max - f.usos END AS usos_restantes
            FROM public.folio f
            WHERE f.promocion_id IS NOT NULL AND f.estado = @Activo AND f.tipo_folio <> @Compra AND NOT starts_with(f.codigo, @Web)
              AND (f.fecha_vencimiento IS NULL OR f.fecha_vencimiento >= CURRENT_DATE)
              AND (f.usos_max IS NULL OR f.usos < f.usos_max)
              AND ((f.codigo = ANY(@Codigos) AND f.tipo_folio <> @Mastercard)
                OR (f.tipo_folio = @Mastercard AND f.promocion_id = ANY(@PromocionesMastercard)))
            ORDER BY f.folio_id
            {(bloquear ? "FOR UPDATE" : "")}
            """;
        return (await db.QueryAsync<FilaFolio>(Cmd(sql, new { Codigos = codigos.ToArray(), PromocionesMastercard = promocionesMastercard.ToArray(),
                Activo = "activo", Compra = "Compra", Web = FolioCompra.Prefijo, Mastercard })))
            .Select(f => new FolioPromocion(f.FolioId, f.Codigo, f.PromocionId, f.TipoFolio, f.TipoUso, f.UsosRestantes)).ToList();
    }

    public Task BloquearTarjetaAsync(string huella) =>
        db.ExecuteAsync(Cmd("SELECT pg_advisory_xact_lock(hashtextextended(@Clave, 0))", new { Clave = "tarjeta-promocion:" + huella }));

    public async Task<IReadOnlyList<Tarifa>> TarifasCotizacionAsync(int funcionId, IReadOnlyList<BoletoCompra> asientos)
    {
        var ids = asientos.Select(b => b.AsientoId).ToArray();
        var propios = await db.ExecuteScalarAsync<int>(Cmd(
            "SELECT count(*) FROM public.asiento WHERE funcion_id = @FuncionId AND asiento_id = ANY(@Ids)", new { funcionId, ids }));
        if (propios != ids.Length) throw new ConflictoCompra("Uno o más asientos no son de esta función.");
        var args = new { ids, Tipos = asientos.Select(b => b.TipoBoletoId).ToArray(), FormatosLentes = CargoLentes.Formatos };
        return (await db.QueryAsync<Tarifa>(Cmd(Tarifas, args))).AsList();
    }

    /// <summary>Campos de <c>pago.respuesta_proveedor</c> con la tarjeta Mastercard de la promoción (nunca el número completo).</summary>
    internal const string CampoHuellaTarjeta = "huellaTarjeta", CampoUltimosTarjeta = "tarjetaPromocion";
}
