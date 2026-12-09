using System.Data.Common;
using Cinepolis.Application;
using Cinepolis.Domain;
using Dapper;

namespace Cinepolis.Infrastructure;

/// <summary>Ejecuta las operaciones de venta sobre la conexión y transacción de la unidad de trabajo.</summary>
internal sealed partial class TransaccionOrden(DbConnection db, DbTransaction tx, DulceriaRepository dulceria,
    CancellationToken token) : ITransaccionOrden
{
    private const string Bloquear = """
        SELECT asiento_id FROM public.asiento WHERE funcion_id = @FuncionId AND asiento_id = ANY(@Ids)
        ORDER BY asiento_id FOR UPDATE
        """;
    private const string Convertir = """
        UPDATE public.carrito c SET estado = @Convertido, socio_id = @SocioId
        FROM public.detalle_carrito d JOIN public.asiento a ON a.asiento_id = d.asiento_id
        WHERE d.carrito_id = c.carrito_id AND d.tipo_item = @Boleto AND a.asiento_id = ANY(@Ids)
          AND a.estado = @Reservado AND c.estado = @Activo AND c.uuid_sesion_web = @Titular
          AND c.fecha_expiracion > clock_timestamp()::timestamp
        RETURNING a.asiento_id
        """;
    private const string Tarifas = $"""
        SELECT a.asiento_id, t.tipo_boleto_id, coalesce(t.precio_fijo, p.precio) AS precio,
            p.cargo_servicio_online AS cargo, {CargoLentes.Sql} AS lentes
        FROM unnest(@Ids, @Tipos) AS i(asiento_id, tipo_boleto_id)
        JOIN public.asiento a USING (asiento_id) JOIN public.funcion f USING (funcion_id)
        JOIN public.sala s USING (sala_id) JOIN public.tipo_boleto t ON t.tipo_boleto_id = i.tipo_boleto_id
        JOIN LATERAL (SELECT b.precio, b.cargo_servicio_online FROM public.precio_boleto b
            WHERE b.complejo_id = s.complejo_id AND b.formato_id = f.formato_id AND b.tipo_sala = s.tipo_sala
              AND b.tipo_boleto_id = t.tipo_boleto_id AND (b.area_category_code = a.area_category_code OR b.area_category_code IS NULL)
            ORDER BY b.area_category_code NULLS LAST LIMIT 1) p ON TRUE
        WHERE f.activa AND f.fecha_funcion + f.hora_inicio > LOCALTIMESTAMP
        """;

    private CommandDefinition Cmd(string sql, object args) => new(sql, args, tx, cancellationToken: token);

    public async Task<Ticket?> RecuperarIntentoAsync(IntentoPago intento, int? socio)
    {
        await db.ExecuteAsync(Cmd("SELECT pg_advisory_xact_lock(hashtextextended(@Clave, 0))", intento));
        var dato = await db.QuerySingleOrDefaultAsync<IntentoPrevio>(Cmd("""
            SELECT p.respuesta_proveedor ->> @Campo AS huella, f.codigo AS folio
            FROM public.pago p JOIN public.folio f USING (venta_id)
            WHERE p.idempotency_key = @Clave
            """, new { intento.Clave, Campo = "huella" }));
        if (dato is null) return null;
        if (dato.Huella != intento.Huella) throw new ConflictoCompra("La clave ya corresponde a otra solicitud.");
        return await OrdenRepository.Consultar(db, tx, dato.Folio, socio, token)
            ?? throw new ConflictoCompra("No se pudo recuperar el comprobante del intento.");
    }
    private sealed record IntentoPrevio(string Huella, string Folio);

    public async Task ValidarVipAsync(DestinoVip destino, int complejo, int? socio)
    {
        if (!await EntregaVipHabilitadaAsync())
            throw new ConflictoCompra("El registro de entregas VIP aún no está habilitado en este cine.");
        var butacas = await LeerButacasVipAsync(destino.FolioOrigen, complejo, socio, destino.FuncionId, destino.AsientoId);
        if (butacas.Count == 0) throw new ConflictoCompra("El boleto no ampara esta entrega VIP.");
    }

    public async Task<OpcionesEntregaVip> ConsultarVipAsync(string folio, int complejo, int? socio) =>
        new(await EntregaVipHabilitadaAsync(), await LeerButacasVipAsync(folio, complejo, socio, null, null));

    private Task<bool> EntregaVipHabilitadaAsync() =>
        db.ExecuteScalarAsync<bool>(Cmd("SELECT to_regclass(@Tabla) IS NOT NULL", new { Tabla = "public.entrega_vip" }));

    private async Task<IReadOnlyList<ButacaEntregaVip>> LeerButacasVipAsync(string folioOrigen, int complejo, int? socio,
        int? funcionId, int? asientoId) =>
        (await db.QueryAsync<ButacaEntregaVip>(Cmd("""
            SELECT f.funcion_id, a.asiento_id, a.fila, a.columna
            FROM public.detalle_venta_boleto b JOIN public.venta v USING (venta_id)
            JOIN public.folio fol USING (venta_id) JOIN public.asiento a USING (asiento_id)
            JOIN public.funcion f USING (funcion_id) JOIN public.sala s USING (sala_id)
            JOIN public.complejo c ON c.complejo_id = s.complejo_id
            WHERE fol.codigo = @FolioOrigen AND b.estado = @Activo AND v.estado = @Pagada
              AND (v.socio_id IS NULL OR v.socio_id = @Socio) AND c.complejo_id = @Complejo
              AND c.tipo_complejo = @Vip AND f.activa AND f.fecha_funcion = CURRENT_DATE
              AND f.fecha_funcion + f.hora_termino + CASE WHEN f.hora_termino < f.hora_inicio
                    THEN interval '1 day' ELSE interval '0 day' END > LOCALTIMESTAMP
              AND (CAST(@FuncionId AS integer) IS NULL OR f.funcion_id = @FuncionId)
              AND (CAST(@AsientoId AS integer) IS NULL OR a.asiento_id = @AsientoId)
            ORDER BY a.fila, a.columna, a.asiento_id
            FOR SHARE OF b,v,f
            """, new { folioOrigen, funcionId, asientoId, socio, complejo, Activo = "activo", Pagada = "pagada", Vip = "VIP" }))).AsList();

    /// <inheritdoc/>
    public async Task<DisponibilidadCompra> TomarReservasAsync(Checkout compra, string conexion, int? socioId)
    {
        var ids = compra.Asientos.Select(b => b.AsientoId).ToArray();
        var args = new { compra.FuncionId, ids, Tipos = compra.Asientos.Select(b => b.TipoBoletoId).ToArray(),
            Titular = "sala:" + conexion, socioId, Activo = "activo", Convertido = "convertido", Reservado = "reservado", Boleto = "boleto",
            FormatosLentes = CargoLentes.Formatos };
        var bloqueados = (await db.QueryAsync<int>(Cmd(Bloquear, args))).AsList();
        var convertidos = (await db.QueryAsync<int>(Cmd(Convertir, args))).AsList();
        var tarifas = (await db.QueryAsync<Tarifa>(Cmd(Tarifas, args))).AsList();
        return new(bloqueados, convertidos, tarifas);
    }

    /// <inheritdoc/>
    public async Task<IReadOnlyList<SeleccionCatalogo>> CatalogoAsync(Checkout compra)
    {
        var productos = new List<SeleccionCatalogo>();
        if (compra.Productos.Length > 0)
        {
            int complejoId;
            if (compra.FuncionId is int funcionId)
            {
                complejoId = await db.QuerySingleOrDefaultAsync<int?>(Cmd("""
                    SELECT s.complejo_id FROM public.funcion f JOIN public.sala s USING (sala_id)
                    WHERE f.funcion_id = @FuncionId AND f.fecha_funcion = CURRENT_DATE
                    """, new { funcionId })) ?? throw new ConflictoCompra("Compra tus alimentos el día de la función.");
                if (compra.ComplejoId is int indicado && indicado != complejoId)
                    throw new ConflictoCompra("Los alimentos deben pertenecer al cine de la función.");
            }
            else
            {
                complejoId = compra.ComplejoId ?? throw new ConflictoCompra("Falta el complejo.");
                var tipo = await db.QuerySingleOrDefaultAsync<string>(Cmd(
                    "SELECT tipo_complejo FROM public.complejo WHERE complejo_id = @ComplejoId", new { complejoId }));
                if (tipo is null) throw new ConflictoCompra("El complejo no existe.");
                if (tipo == "VIP" && compra.EntregaVip == null) throw new ConflictoCompra("La entrega VIP requiere un boleto, función y asiento válidos.");
            }
            foreach (var grupo in compra.Productos.GroupBy(p => p.CatalogoId))
            {
                var catalogo = (await dulceria.LeerProductos(db, complejoId,
                    grupo.Select(p => p.ProductoId).Distinct().ToArray(), tx, token, grupo.Key)).ToDictionary(p => p.ProductoId);
                foreach (var linea in grupo)
                {
                    if (!catalogo.TryGetValue(linea.ProductoId, out var p)) throw new ConflictoCompra("Producto no disponible en este complejo.");
                    productos.Add(new(linea, p));
                }
            }
        }

        return productos;
    }

    /// <inheritdoc/>
    public async Task<SaldoClub?> ClubAsync(int? socioId)
    {
        SaldoClub? club = null;
        if (socioId.HasValue)
        {
            await PeriodoClub.ActualizarAsync(db, tx, socioId.Value, token);
            club = await db.QuerySingleOrDefaultAsync<SaldoClub>(Cmd("""
                SELECT c.numero_tarjeta, c.puntos_acumulados AS saldo, n.porcentaje_acumulacion_puntos AS porcentaje,
                    c.puntos_vencen_fecha >= CURRENT_DATE AS vigente
                FROM public.cuenta_club c JOIN public.nivel_club n USING (nivel_id)
                WHERE c.socio_id = @SocioId FOR UPDATE OF c
                """, new { socioId })) ?? throw new ConflictoCompra("La cuenta Club ya no existe.");
        }
        return club;
    }

    public Task<bool> PuedeCanjearBoletoAsync(int socioId, OfertaBoletoClub oferta, int unidades) =>
        db.ExecuteScalarAsync<bool>(Cmd("""
            SELECT EXISTS (
                SELECT 1 FROM public.promocion p JOIN public.cuenta_club c ON c.socio_id=@SocioId
                JOIN public.nivel_club n ON n.nivel_id=c.nivel_id
                JOIN public.funcion f ON f.funcion_id=@FuncionId JOIN public.sala s USING(sala_id)
                JOIN public.complejo cine USING(complejo_id)
                WHERE p.promocion_id=@PromocionId AND p.tipo_promocion=@Tipo AND f.activa AND NOT f.es_preventa
                  AND f.fecha_funcion+f.hora_inicio>LOCALTIMESTAMP
                  AND CURRENT_DATE >= p.fecha_inicio_vigencia AND (p.fecha_fin_vigencia IS NULL OR CURRENT_DATE<=p.fecha_fin_vigencia)
                  AND p.activo AND (p.nivel_id IS NULL OR (SELECT r.visitas_min_semestre FROM public.nivel_club r WHERE r.nivel_id = p.nivel_id) <= n.visitas_min_semestre)
                  AND (p.aplica_todos OR EXISTS (SELECT 1 FROM public.promocion_complejo pc
                        WHERE pc.promocion_id=p.promocion_id AND pc.complejo_id=cine.complejo_id))
                  AND (NOT @Bienvenida OR (cine.tipo_complejo=@Tradicional AND c.fecha_registro<CURRENT_DATE))
                  AND (NOT @Cumple OR extract(month FROM CURRENT_DATE)=extract(month FROM c.fecha_nacimiento))
                  AND @Unidades + (SELECT coalesce(sum(d.cantidad),0) FROM public.detalle_venta_promocion d
                      JOIN public.venta v USING(venta_id) WHERE d.promocion_id=p.promocion_id AND v.socio_id=c.socio_id
                        AND (@Bienvenida OR v.fecha_venta >= CASE WHEN @Cumple THEN CURRENT_DATE ELSE
                            make_date(extract(year FROM CURRENT_DATE)::int,CASE WHEN extract(month FROM CURRENT_DATE)<=6 THEN 1 ELSE 7 END,1) END))
                    <= CASE WHEN @Preferente THEN CASE WHEN n.visitas_min_semestre>=24 THEN 12 WHEN n.visitas_min_semestre>=12 THEN 6 ELSE 0 END ELSE 1 END)
            """,
            new { socioId, oferta.FuncionId, oferta.PromocionId, unidades, Bienvenida=oferta.Codigo=="bienvenida",
                Cumple=oferta.Codigo=="cumpleanos", Preferente=oferta.Codigo=="boletos_semestre", Tradicional="Tradicional",
                Tipo=oferta.Codigo=="boletos_semestre"?"precio_especial":"2x1" }));

    // ServicioOrdenes ya bloqueó la cuenta mediante ClubAsync. El conteo y la inserción
    // del canje quedan serializados para este titular hasta el commit.
    public async Task<bool> PuedeCanjearAsync(int socioId, int funcionId, int promocionId, bool lunes) =>
        await CupoPromocionAsync(socioId, funcionId, promocionId, lunes) > 0;

    public Task<int?> CupoPromocionAsync(int socioId, int funcionId, int promocionId, bool lunes) =>
        db.QuerySingleOrDefaultAsync<int?>(Cmd("""
                SELECT greatest(0, @Limite - (
                    SELECT count(*) FROM public.detalle_venta_promocion d JOIN public.venta v USING (venta_id)
                    WHERE d.promocion_id = p.promocion_id AND v.socio_id = c.socio_id
                      AND v.fecha_venta >= CURRENT_DATE AND v.fecha_venta < CURRENT_DATE + 1))::integer
                FROM public.promocion p JOIN public.funcion f ON f.funcion_id = @FuncionId
                JOIN public.sala s USING (sala_id) JOIN public.cuenta_club c ON c.socio_id = @SocioId
                JOIN public.nivel_club n ON n.nivel_id = c.nivel_id
                WHERE p.promocion_id = @PromocionId AND p.tipo_promocion = @Tipo
                  AND f.activa AND NOT f.es_preventa AND f.fecha_funcion = CURRENT_DATE
                  AND f.fecha_funcion + f.hora_inicio > LOCALTIMESTAMP
                  AND extract(isodow FROM CURRENT_DATE) = @Dia
                  AND (NOT @Lunes OR EXISTS (SELECT 1 FROM public.complejo complejo
                      WHERE complejo.complejo_id = s.complejo_id AND complejo.tipo_complejo = @Tradicional))
                  AND CURRENT_DATE >= p.fecha_inicio_vigencia AND (p.fecha_fin_vigencia IS NULL OR CURRENT_DATE <= p.fecha_fin_vigencia)
                  AND p.activo AND (p.nivel_id IS NULL OR (SELECT r.visitas_min_semestre FROM public.nivel_club r WHERE r.nivel_id = p.nivel_id) <= n.visitas_min_semestre)
                  AND (p.aplica_todos OR EXISTS (SELECT 1 FROM public.promocion_complejo pc
                      WHERE pc.promocion_id = p.promocion_id AND pc.complejo_id = s.complejo_id))
            """, new { socioId, funcionId, promocionId, Tipo = lunes ? "combo" : "2x1", Dia = lunes ? 1 : 2,
                lunes, Tradicional = "Tradicional", Limite = lunes ? 1 : 5 }));

    /// <inheritdoc/>
    public async Task<Ticket> GuardarAsync(OrdenCotizada orden, PagoCompra pago, int? socioId, decimal? puntos, string movimiento,
        decimal canjeParcial = 0m)
    {
        var (cargo, _, total, folio, boletos, productos) = orden;
        var ids = boletos.Select(b => b.AsientoId).ToArray();
        // Con puntos que cubren todo, la venta queda pagada con puntos aunque se haya elegido otra forma de pago.
        var dinero = total - canjeParcial;
        var formaPago = canjeParcial > 0 && dinero <= 0 ? "Puntos" : pago.FormaPago;
        int ventaId = await db.QuerySingleAsync<int>(Cmd("""
            INSERT INTO public.venta (importe_total, cargo_servicio, cargo_extra_total, descuento_total, forma_pago, tipo_venta, socio_id, nombre_comprador, correo_comprador, complejo_id, fecha_venta)
            VALUES (@Total, @Cargo, @CargoExtra, @Descuento, @FormaPago, @Canal, @SocioId, @Nombre, @Correo, @ComplejoId,
                CURRENT_TIMESTAMP AT TIME ZONE COALESCE(@ZonaHoraria, current_setting('TimeZone'))) RETURNING venta_id
            """, new { ZonaHoraria = ids.Length == 0 ? "America/Mexico_City" : null, orden.ComplejoId, total, cargo, orden.CargoExtra, orden.Descuento,
                FormaPago = formaPago, pago.Nombre, pago.Correo, Canal = "Online", socioId }));
        await db.ExecuteAsync(Cmd("""
            INSERT INTO public.detalle_venta_boleto (venta_id, asiento_id, tipo_boleto_id, precio_unitario, cargo_extra, concepto_extra)
            SELECT @VentaId, i.asiento_id, i.tipo_boleto_id, i.precio, i.extra, CASE WHEN i.extra > 0 THEN @Concepto END
            FROM unnest(@Ids, @Tipos, @Precios, @Extras) AS i(asiento_id, tipo_boleto_id, precio, extra)
            """, new { ventaId, Ids = boletos.Select(b => b.AsientoId).ToArray(),
                Tipos = boletos.Select(b => b.TipoBoletoId).ToArray(), Precios = boletos.Select(b => b.Precio).ToArray(),
                Extras = boletos.Select(b => b.Lentes).ToArray(), Concepto = Tarifa.ConceptoLentes }));
        if (orden.EntregaVip is {} destino)
            await db.ExecuteAsync(Cmd("""
                INSERT INTO public.entrega_vip (venta_id, folio_origen, funcion_id, asiento_id)
                VALUES (@VentaId,@FolioOrigen,@FuncionId,@AsientoId)
                """, new { ventaId, destino.FolioOrigen, destino.FuncionId, destino.AsientoId }));
        // Un pago por medio: los puntos (Club) y, si queda algo, la forma de pago elegida. La clave de idempotencia y la
        // huella van en el pago principal (el de dinero o, si no hay, el de puntos).
        const string InsertarPago = """
            INSERT INTO public.pago (venta_id, proveedor, monto, estado, idempotency_key, respuesta_proveedor)
            VALUES (@VentaId,@Proveedor,@Monto,@Estado,@Clave,jsonb_build_object(CAST(@Campo AS text),CAST(@Huella AS text),
                CAST(@CampoVisita AS text),CAST(@PromocionSumaVisita AS boolean))
                || CASE WHEN CAST(@HuellaTarjeta AS text) IS NULL THEN '{}'::jsonb
                    ELSE jsonb_build_object(CAST(@CampoTarjeta AS text), CAST(@UltimosTarjeta AS text),
                        CAST(@CampoHuellaTarjeta AS text), CAST(@HuellaTarjeta AS text)) END)
            """;
        var principal = new { ventaId, Monto = canjeParcial > 0 ? Math.Max(dinero, 0m) : total,
            Proveedor = formaPago == "Puntos" ? "Club" : "Simulacion",
            Estado = "aprobado", Clave = orden.Intento?.Clave, Huella = orden.Intento?.Huella, Campo = "huella",
            CampoVisita = "promocionSumaVisita", orden.PromocionSumaVisita,
            // La tarjeta de una promoción Mastercard: su terminación y su huella (para el cupo por tarjeta), nunca el número.
            HuellaTarjeta = orden.Tarjeta?.Huella, UltimosTarjeta = orden.Tarjeta?.Ultimos4,
            CampoTarjeta = CampoUltimosTarjeta, CampoHuellaTarjeta };
        if (canjeParcial > 0 && dinero > 0)
            await db.ExecuteAsync(Cmd(InsertarPago, principal with { Monto = canjeParcial, Proveedor = "Club", Clave = (string?)null, Huella = (string?)null,
                HuellaTarjeta = (string?)null, UltimosTarjeta = (string?)null }));
        await db.ExecuteAsync(Cmd(InsertarPago, canjeParcial > 0 && dinero <= 0 ? principal with { Monto = total } : principal));
        if (orden.PromocionId is int promocionId)
            await db.ExecuteAsync(Cmd("""
                INSERT INTO public.detalle_venta_promocion (venta_id, promocion_id, cantidad)
                VALUES (@VentaId, @PromocionId, @Cantidad)
                """, new { ventaId, promocionId, Cantidad = orden.UnidadesPromocion }));
        // Promociones del contrato v1: el descuento de cada una y el folio que se usó; el folio suma sus usos.
        foreach (var promocion in orden.Promociones)
        {
            await db.ExecuteAsync(Cmd("""
                INSERT INTO public.detalle_venta_promocion (venta_id, promocion_id, cantidad, monto_descuento, folio_id)
                VALUES (@VentaId, @PromocionId, @Cantidad, @Descuento, @FolioId)
                """, new { ventaId, promocion.PromocionId, promocion.Cantidad, promocion.Descuento, promocion.FolioId }));
            if (promocion.FolioId is int folioId)
                await db.ExecuteAsync(Cmd("""
                    UPDATE public.folio SET usos = usos + @Cantidad,
                        estado = CASE WHEN usos_max IS NOT NULL AND usos + @Cantidad >= usos_max THEN @Usado ELSE estado END
                    WHERE folio_id = @FolioId
                    """, new { folioId, promocion.Cantidad, Usado = "usado" }));
        }
        foreach (var p in productos)
        {
            var detalleId = await db.QuerySingleAsync<int>(Cmd("""
                INSERT INTO public.detalle_venta_producto (venta_id, producto_id, cantidad, precio_unitario)
                VALUES (@VentaId, @ProductoId, @Cantidad, @Precio) RETURNING detalle_producto_id
                """, new { ventaId, p.ProductoId, p.Cantidad, p.Precio }));
            if (p.Opciones.Length > 0)
                await db.ExecuteAsync(Cmd("""
                    INSERT INTO public.personalizacion_venta (detalle_venta_producto_id, opcion_id, cantidad)
                    SELECT @DetalleId, opcion, @Cantidad FROM unnest(@Opciones) AS opcion
                    """, new { detalleId, p.Opciones, p.Cantidad }));
        }
        await db.ExecuteAsync(Cmd("UPDATE public.asiento SET estado = @Vendido WHERE asiento_id = ANY(@Ids)",
            new { ids, Vendido = "vendido" }));
        if (canjeParcial > 0)
            await db.ExecuteAsync(Cmd("""
                INSERT INTO public.detalle_puntos (venta_id, socio_id, cantidad_puntos, tipo_movimiento)
                VALUES (@VentaId, @SocioId, @Puntos, @Movimiento)
                """, new { ventaId, socioId, Puntos = canjeParcial, Movimiento = "canje" }));
        if (puntos.HasValue)
        {
            await db.ExecuteAsync(Cmd("""
                INSERT INTO public.detalle_puntos (venta_id, socio_id, cantidad_puntos, tipo_movimiento)
                VALUES (@VentaId, @SocioId, @Puntos, @Movimiento)
                """, new { ventaId, socioId, Puntos = puntos,
                    Movimiento = movimiento }));
            if (movimiento == "acumulacion" && puntos > 0 && (orden.PromocionId is null || orden.PromocionSumaVisita))
                await RegistrarVisitaOrdinariaAsync(ventaId, socioId!.Value);
        }
        await db.ExecuteAsync(Cmd("""
            INSERT INTO public.folio (codigo, tipo_folio, tipo_uso, venta_id, socio_id)
            VALUES (@Folio, @Tipo, @Uso, @VentaId, @SocioId)
            """, new { folio, Tipo = "Compra", Uso = boletos.Count == 0 ? "alimentos" : "boletos", ventaId, socioId }));
        var ticket = await OrdenRepository.Consultar(db, tx, folio, socioId, token) ?? throw new InvalidOperationException("Falta el ticket de la venta.");
        return ticket;
    }

    // ClubAsync mantiene bloqueada la cuenta hasta el commit. Dos compras del mismo
    // socio no pueden observar simultáneamente que ambas son su primera visita del día.
    private Task RegistrarVisitaOrdinariaAsync(int ventaId, int socioId) => db.ExecuteAsync(Cmd($"""
        WITH compra AS (
            SELECT fecha_venta::date AS dia,
                   concat(extract(year FROM fecha_venta), '-', CASE WHEN extract(month FROM fecha_venta) <= 6 THEN 1 ELSE 2 END) AS semestre
            FROM public.venta WHERE venta_id = @VentaId
        )
        UPDATE public.cuenta_club c SET
            visitas_semestre_actual = CASE WHEN c.semestre_actual = compra.semestre
                THEN c.visitas_semestre_actual + 1 ELSE 1 END,
            semestre_actual = compra.semestre
        FROM compra
        WHERE c.socio_id = @SocioId AND NOT EXISTS (
            SELECT 1 FROM public.venta v
            JOIN public.detalle_puntos dp ON dp.venta_id = v.venta_id
            WHERE v.socio_id = c.socio_id AND v.venta_id <> @VentaId
              AND v.fecha_venta >= compra.dia AND v.fecha_venta < compra.dia + 1
              AND dp.tipo_movimiento = @Acumulacion AND dp.cantidad_puntos > 0
              AND {PeriodoClub.VentaConVisita}
        )
        """, new { ventaId, socioId, Acumulacion = "acumulacion", CampoVisita = "promocionSumaVisita", ValorVisita = "true" }));

}
