using Cinepolis.Application;

/// <summary>Reglas del motor de promociones (sin base de datos): asientos en orden, bloqueos, cupo, folios y acumulables.</summary>
internal static class PruebasPromociones
{
    private static readonly ContextoPromocion Martes = new(new DateOnly(2026, 12, 8), new TimeOnly(18, 0), "Tradicional", 11, 1, null, null);
    private static readonly ContextoPromocion SocioFan = Martes with { SocioId = 7, SocioVisitasMin = 0 };

    private static ReglaPromocion Regla(int id, string beneficio, decimal? valor = null) => new() {
        PromocionId = id, Nombre = $"Promo {id}", Tipo = "descuento", AplicaA = "boletos", Beneficio = beneficio, Valor = valor };

    public static void Ejecutar()
    {
        void Esperar(bool ok, string regla) { if (!ok) throw new Exception("Promociones: " + regla); }
        UnidadBoleto[] tres = [new(30, 74m), new(10, 74m), new(20, 60m)];
        var sinUsos = new Dictionary<int, int>();

        // 2×1: toma los dos primeros asientos elegidos (30 y 10) y el segundo sale gratis.
        var dosPorUno = Regla(1, "2x1") with { Dias = [2], TiposSala = ["Tradicional"], BoletosMin = 2 };
        var r = MotorPromociones.Evaluar([dosPorUno], Martes, tres, [], [new(1, 1)], sinUsos, [], false);
        var p = r.Promociones.Single();
        Esperar(p.Estado == MotorPromociones.Aplicada && p.Asientos.SequenceEqual([30, 10]) && r.Descuento == 74m
            && r.DescuentoAsientos[10] == 74m, "2x1 con los primeros asientos");
        Esperar(p.Maximo == 1, "2x1 sin asientos para otro par");
        // «Disponibles»: un 2×1 hasta 4 boletos se elige 2 veces por compra; sin tope, hasta 10 asientos (5 pares).
        Esperar(MotorPromociones.Evaluar([dosPorUno with { BoletosMax = 4 }], Martes, tres, [], [], sinUsos, [], false).Promociones.Single().Disponibles == 2,
            "2x1 hasta 4 boletos");
        Esperar(p.Disponibles == 5, "2x1 sin tope de boletos");

        // Con un solo asiento, bloqueada con el motivo; en otro día o sala no se ofrece.
        r = MotorPromociones.Evaluar([dosPorUno], Martes, [new(30, 74m)], [], [new(1, 1)], sinUsos, [], false);
        Esperar(r.Promociones.Single().Estado == MotorPromociones.Bloqueada && r.Descuento == 0m
            && r.Promociones.Single().Motivo!.Contains("por lo menos 2 asientos"), "2x1 con un asiento");
        Esperar(MotorPromociones.Evaluar([dosPorUno], Martes with { Fecha = new DateOnly(2026, 12, 9) }, tres, [], [], sinUsos, [], false)
            .Promociones.Count == 0, "2x1 fuera de su día");
        Esperar(MotorPromociones.Evaluar([dosPorUno], Martes with { TipoSala = "VIP" }, tres, [], [], sinUsos, [], false)
            .Promociones.Count == 0, "2x1 en otra sala");

        // Nivel: oculta sin sesión; bloqueada para un nivel menor.
        var fanatico = Regla(2, "precio_fijo", 49m) with { NivelId = 2, NivelNombre = "Fanático", NivelVisitasMin = 12 };
        Esperar(MotorPromociones.Evaluar([fanatico], Martes, tres, [], [], sinUsos, [], false).Promociones.Count == 0, "nivel sin sesión");
        Esperar(MotorPromociones.Evaluar([fanatico], SocioFan, tres, [], [new(2, 1)], sinUsos, [], false).Promociones.Single().Estado
            == MotorPromociones.Bloqueada, "nivel menor");
        r = MotorPromociones.Evaluar([fanatico], SocioFan with { SocioVisitasMin = 24 }, tres, [], [new(2, 3)], sinUsos, [], false);
        Esperar(r.Descuento == 25m + 25m + 11m, "precio fijo por boleto para un nivel superior");

        // Cupo por socio.
        var cupo = Regla(3, "porcentaje", 50m) with { Cupo = 2, PeriodoCupo = "mes" };
        Esperar(MotorPromociones.Evaluar([cupo], Martes, tres, [], [new(3, 1)], sinUsos, [], false).Promociones.Single().Motivo!
            .Contains("Inicia sesión"), "cupo sin sesión");
        r = MotorPromociones.Evaluar([cupo], SocioFan, tres, [], [new(3, 3)], new Dictionary<int, int> { [3] = 1 }, [], false);
        Esperar(r.Promociones.Single().Cantidad == 1 && r.Promociones.Single().Disponibles == 1 && r.Descuento == 37m, "cupo restante");

        // Folio requerido y compatible con boletos.
        var folio = Regla(4, "monto_fijo", 20m) with { RequiereFolio = true };
        Esperar(MotorPromociones.Evaluar([folio], Martes, tres, [], [new(4, 1)], sinUsos, [], false).Promociones.Single().Estado
            == MotorPromociones.Bloqueada, "folio faltante");
        r = MotorPromociones.Evaluar([folio], Martes, tres, [], [new(4, 3)], sinUsos,
            [new FolioPromocion(9, "CINE20", 4, "Promocional", "boletos", 2)], false);
        Esperar(r.Promociones.Single().Cantidad == 2 && r.Promociones.Single().FolioId == 9 && r.Descuento == 40m, "folio con dos usos");

        // No acumulables: la segunda queda bloqueada y se avisa.
        var otra = Regla(5, "porcentaje", 10m);
        r = MotorPromociones.Evaluar([dosPorUno, otra], Martes, tres, [], [new(1, 1), new(5, 1)], sinUsos, [], false);
        Esperar(r.Incompatibles && r.Promociones.Single(x => x.PromocionId == 5).Estado == MotorPromociones.Bloqueada, "no acumulables");
        r = MotorPromociones.Evaluar([dosPorUno with { Acumulable = true }, otra with { Acumulable = true }], Martes, tres, [], [new(1, 1), new(5, 1)],
            sinUsos, [], false);
        Esperar(r.Descuento == 74m + 6m && r.Promociones.Single(x => x.PromocionId == 5).Asientos.SequenceEqual([20]), "acumulables en orden");

        // Dulcería: 2×1 en piezas del mismo producto; Mastercard exige la tarjeta validada.
        var dulce = Regla(6, "2x1") with { AplicaA = "dulceria" };
        r = MotorPromociones.Evaluar([dulce], Martes, [], [new(0, 5, 90m), new(0, 5, 90m), new(1, 8, 40m)], [new(6, 1)], sinUsos, [], false);
        Esperar(r.Descuento == 90m && r.DescuentoDulceria == 90m, "2x1 en dulcería");
        var mastercard = Regla(7, "2x1") with { Mastercard = true };
        Esperar(MotorPromociones.Evaluar([mastercard], Martes, tres, [], [new(7, 1)], sinUsos, [], false).Promociones.Single().Estado
            == MotorPromociones.Bloqueada, "Mastercard sin tarjeta");
        r = MotorPromociones.Evaluar([mastercard], Martes, tres, [], [new(7, 1)], sinUsos,
            [new FolioPromocion(11, "MC2X1", 7, "Mastercard2x1", "boletos", null)], true);
        Esperar(r.Descuento == 74m && r.Promociones.Single().FolioId == 11, "Mastercard con tarjeta");

        // Tarjeta: 16 dígitos, Mastercard y Luhn.
        Esperar(ValidadorTarjeta.Error("5555 5555 5555 4444") is null && ValidadorTarjeta.Error("2223003122003222") is null, "tarjetas de prueba");
        Esperar(ValidadorTarjeta.Error("4111111111111111") is not null && ValidadorTarjeta.Error("5555555555554445") is not null
            && ValidadorTarjeta.Error("555555555555444") is not null, "tarjetas inválidas");
        Console.WriteLine("PASS motor de promociones: orden de asientos, bloqueos, nivel, cupo, folios, acumulables, dulcería y Mastercard.");
    }
}
