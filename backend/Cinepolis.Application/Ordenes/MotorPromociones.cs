namespace Cinepolis.Application;

/// <summary>
/// Una promoción con sus reglas de cobro (contrato de promociones v1: <c>promocion</c> y <c>promocion_formato</c>).
/// <paramref name="NivelVisitasMin"/> ordena los niveles del Club: un socio de ese nivel o de uno superior la puede usar.
/// <paramref name="Mastercard"/>: la promoción tiene un folio <c>Mastercard2x1</c> activo; se usa validando una tarjeta.
/// </summary>
public sealed record ReglaPromocion(
    int PromocionId, string Nombre, string Tipo, string? Descripcion, string? Restricciones,
    int? NivelId, string? NivelNombre, int? NivelVisitasMin,
    string AplicaA, string? Beneficio, decimal? Valor, int? ProductoRegaloId, string? ProductoRegaloNombre,
    short[]? Dias, string[]? TiposSala, int[] Formatos, TimeOnly? HoraMin, TimeOnly? HoraMax,
    short? BoletosMin, short? BoletosMax, int? Cupo, string? PeriodoCupo,
    bool Acumulable, bool RequiereFolio, bool Mastercard)
{
    public ReglaPromocion() : this(0, "", "", null, null, null, null, null, "boletos", null, null, null, null, null, null, [], null, null,
        null, null, null, null, false, false, false) { }
}

/// <summary>
/// Datos de la compra que deciden qué promociones aplican. <paramref name="Fecha"/> es el día de la función (o de hoy en
/// un pedido solo de dulcería) y <paramref name="Hora"/>, la hora de inicio de la función (o la hora actual).
/// </summary>
public sealed record ContextoPromocion(DateOnly Fecha, TimeOnly Hora, string? TipoSala, int? FormatoId, int ComplejoId,
    int? SocioId, int? SocioVisitasMin);

/// <summary>Un asiento de la compra, en el orden en que el cliente lo eligió, con su precio de lista.</summary>
public sealed record UnidadBoleto(int AsientoId, decimal Precio);
/// <summary>Una pieza de dulcería (una por cada unidad de cada línea), en el orden del pedido.</summary>
public sealed record UnidadProducto(int Linea, int ProductoId, decimal Precio);
/// <summary>Folio vigente con usos disponibles. <paramref name="UsosRestantes"/> nulo: ilimitado.</summary>
public sealed record FolioPromocion(int FolioId, string Codigo, int PromocionId, string TipoFolio, string TipoUso, int? UsosRestantes);
/// <summary>Promoción que eligió el cliente y cuántas veces la quiere usar.</summary>
public sealed record PromocionElegida([System.ComponentModel.DataAnnotations.Range(1, int.MaxValue)] int PromocionId,
    [System.ComponentModel.DataAnnotations.Range(0, 99)] int Cantidad);

/// <summary>Cómo queda una promoción para esta compra: disponible, aplicada (con su descuento) o bloqueada (con el motivo).</summary>
public sealed record PromocionEvaluada(
    int PromocionId, string Nombre, string Tipo, string? Descripcion, string? Restricciones, string? NivelClub,
    string AplicaA, string? Beneficio, decimal? Valor, bool RequiereFolio, bool RequiereTarjeta,
    int PorUso, int Cantidad, int Maximo, int? Disponibles, string Estado, string? Motivo, decimal Descuento,
    IReadOnlyList<int> Asientos, int? FolioId);

public sealed record ResultadoPromociones(IReadOnlyList<PromocionEvaluada> Promociones, decimal Descuento, decimal DescuentoDulceria,
    IReadOnlyDictionary<int, decimal> DescuentoAsientos, bool Incompatibles);

/// <summary>
/// Decide qué promociones se ofrecen en una compra y calcula su descuento. No consulta la base: recibe las reglas, los
/// usos del cupo y los folios. Lo usan la cotización (para mostrar) y la compra (para cobrar), así que el navegador
/// nunca decide un descuento.
///
/// Criterios provisionales mientras el contrato no los define (ver <c>docs/integracion-frontend-borrador.md</c>):
/// el 2×1 toma pares de asientos (el más barato sale gratis); porcentaje, precio fijo y monto fijo se aplican por boleto o
/// por pieza; en dulcería el 2×1 toma pares del mismo producto; un producto gratis descuenta una pieza de ese producto
/// del pedido; «ambos» con porcentaje o monto fijo se aplica una vez a toda la compra (boletos y dulcería).
/// </summary>
public static class MotorPromociones
{
    public const string Disponible = "disponible", Aplicada = "aplicada", Bloqueada = "bloqueada";

    public static ResultadoPromociones Evaluar(IReadOnlyList<ReglaPromocion> reglas, ContextoPromocion contexto,
        IReadOnlyList<UnidadBoleto> boletos, IReadOnlyList<UnidadProducto> productos, IReadOnlyList<PromocionElegida> elegidas,
        IReadOnlyDictionary<int, int> usados, IReadOnlyList<FolioPromocion> folios, bool tarjetaValida)
    {
        var visibles = reglas.Where(r => Visible(r, contexto, boletos.Count > 0)).ToList();
        var asientosLibres = boletos.ToList();
        var piezasLibres = productos.ToList();
        var descuentoAsientos = new Dictionary<int, decimal>();
        decimal descuentoDulceria = 0m;
        var aplicadas = new Dictionary<int, (int Cantidad, decimal Descuento, List<int> Asientos, int? FolioId)>();
        var bloqueos = new Dictionary<int, string>();
        var incompatibles = false;

        foreach (var elegida in elegidas.Where(e => e.Cantidad > 0).DistinctBy(e => e.PromocionId))
        {
            var regla = visibles.FirstOrDefault(r => r.PromocionId == elegida.PromocionId);
            if (regla is null || aplicadas.ContainsKey(regla.PromocionId)) continue;
            if (Conflicto(regla, aplicadas.Keys, visibles) is string choque)
            {
                bloqueos[regla.PromocionId] = choque;
                incompatibles = true;
                continue;
            }
            var (maximo, motivo, folio) = Capacidad(regla, contexto, boletos.Count, asientosLibres, piezasLibres, usados, folios, tarjetaValida);
            if (maximo == 0)
            {
                bloqueos[regla.PromocionId] = motivo ?? "Esta promoción no aplica a tu compra.";
                continue;
            }
            var cantidad = Math.Min(elegida.Cantidad, maximo);
            var tomados = new List<int>();
            decimal descuento = 0m;
            for (var uso = 0; uso < cantidad; uso++)
                descuento += Aplicar(regla, asientosLibres, piezasLibres, tomados, descuentoAsientos, ref descuentoDulceria);
            aplicadas[regla.PromocionId] = (cantidad, decimal.Round(descuento, 2), tomados, folio?.FolioId);
        }

        var evaluadas = new List<PromocionEvaluada>();
        foreach (var regla in visibles)
        {
            var porUso = PorUso(regla);
            if (aplicadas.TryGetValue(regla.PromocionId, out var aplicada))
            {
                var (extra, _, _) = Capacidad(regla, contexto, boletos.Count, asientosLibres, piezasLibres, usados, folios, tarjetaValida, aplicada.Cantidad);
                evaluadas.Add(Evaluada(regla, contexto, usados, folios, porUso, aplicada.Cantidad, aplicada.Cantidad + extra, Aplicada, null,
                    aplicada.Descuento, aplicada.Asientos, aplicada.FolioId));
                continue;
            }
            var choque = bloqueos.GetValueOrDefault(regla.PromocionId) ?? Conflicto(regla, aplicadas.Keys, visibles);
            if (choque is not null && !bloqueos.ContainsKey(regla.PromocionId)) incompatibles = true;
            var (maximo, motivo, folio) = Capacidad(regla, contexto, boletos.Count, asientosLibres, piezasLibres, usados, folios, tarjetaValida);
            var razon = choque ?? (maximo == 0 ? motivo ?? "Esta promoción no aplica a tu compra." : null);
            evaluadas.Add(Evaluada(regla, contexto, usados, folios, porUso, 0, razon is null ? maximo : 0, razon is null ? Disponible : Bloqueada, razon,
                0m, [], folio?.FolioId));
        }

        var total = decimal.Round(descuentoAsientos.Values.Sum() + descuentoDulceria, 2);
        return new ResultadoPromociones(evaluadas, total, decimal.Round(descuentoDulceria, 2), descuentoAsientos, incompatibles);
    }

    /// <summary>
    /// Se ofrece si es de esta función: día, horario, sala y formato. Las exclusivas de un nivel no se muestran sin sesión.
    /// Las promociones solo informativas (sin beneficio) no se ofrecen al cobrar.
    /// </summary>
    internal static bool Visible(ReglaPromocion r, ContextoPromocion c, bool conBoletos)
    {
        if (r.Beneficio is null) return false;
        if (r.NivelId is not null && c.SocioId is null) return false;
        if (!conBoletos && r.AplicaA == "boletos" && r.Beneficio != "producto_gratis") return false;
        if (r.Dias is { Length: > 0 } dias && !dias.Contains((short)(int)c.Fecha.DayOfWeek)) return false;
        if (r.HoraMin is TimeOnly desde && c.Hora < desde) return false;
        if (r.HoraMax is TimeOnly hasta && c.Hora > hasta) return false;
        if (conBoletos && r.TiposSala is { Length: > 0 } salas && (c.TipoSala is null || !salas.Contains(c.TipoSala, StringComparer.OrdinalIgnoreCase)))
            return false;
        if (conBoletos && r.Formatos.Length > 0 && (c.FormatoId is null || !r.Formatos.Contains(c.FormatoId.Value))) return false;
        return true;
    }

    /// <summary>Asientos (o piezas) que toma cada uso: dos en un 2×1, uno en lo demás; «ambos» se aplica una vez a toda la compra.</summary>
    internal static int PorUso(ReglaPromocion r) => Completa(r) ? 0 : r.Beneficio == "2x1" ? 2 : 1;

    private static bool Completa(ReglaPromocion r) => r.AplicaA == "ambos" && r.Beneficio is "porcentaje" or "monto_fijo";
    private static bool EnDulceria(ReglaPromocion r) => r.Beneficio == "producto_gratis" || (r.AplicaA == "dulceria" && !Completa(r));

    private static string? Conflicto(ReglaPromocion regla, IEnumerable<int> aplicadas, IReadOnlyList<ReglaPromocion> visibles)
    {
        foreach (var id in aplicadas)
        {
            if (id == regla.PromocionId) continue;
            var otra = visibles.First(r => r.PromocionId == id);
            if (!regla.Acumulable || !otra.Acumulable) return $"No se combina con «{otra.Nombre}».";
        }
        return null;
    }

    /// <summary>Cuántos usos más admite la compra y, si ninguno, por qué.</summary>
    private static (int Maximo, string? Motivo, FolioPromocion? Folio) Capacidad(ReglaPromocion r, ContextoPromocion c, int totalBoletos,
        IReadOnlyList<UnidadBoleto> asientos, IReadOnlyList<UnidadProducto> piezas, IReadOnlyDictionary<int, int> usados,
        IReadOnlyList<FolioPromocion> folios, bool tarjetaValida, int yaAplicados = 0)
    {
        if (r.NivelVisitasMin is int requerido && (c.SocioVisitasMin ?? -1) < requerido)
            return (0, $"Exclusiva para socios Club desde el nivel {r.NivelNombre}.", null);

        FolioPromocion? folio = null;
        if (r.Mastercard)
        {
            if (!tarjetaValida) return (0, "Valida tu tarjeta Mastercard en «Agregar folios y promociones» para usarla.", null);
            folio = folios.FirstOrDefault(f => f.PromocionId == r.PromocionId && f.TipoFolio == "Mastercard2x1");
            if (folio is null) return (0, "La promoción Mastercard ya no tiene usos disponibles.", null);
        }
        else if (r.RequiereFolio)
        {
            folio = folios.FirstOrDefault(f => f.PromocionId == r.PromocionId && f.TipoFolio != "Mastercard2x1" && UsoCompatible(f.TipoUso, r));
            if (folio is null) return (0, "Ingresa tu folio en «Agregar folios y promociones» para usarla.", null);
        }

        int? cupo = null;
        if (r.Cupo is int limite)
        {
            if (c.SocioId is null && !r.Mastercard) return (0, "Inicia sesión con tu cuenta Club para usarla.", folio);
            cupo = Math.Max(0, limite - usados.GetValueOrDefault(r.PromocionId) - yaAplicados);
            if (cupo == 0 && yaAplicados == 0) return (0, $"Ya usaste esta promoción {PeriodoTexto(r.PeriodoCupo)}.", folio);
        }

        var porUso = PorUso(r);
        if (r.BoletosMin is short minimo && totalBoletos < minimo)
            return (0, $"Para poder usar esta promoción debes seleccionar por lo menos {minimo} asientos.", folio);

        int porUnidades;
        string? sinUnidades;
        if (porUso == 0)
        {
            porUnidades = yaAplicados > 0 ? 0 : (asientos.Count + piezas.Count > 0 ? 1 : 0);
            sinUnidades = "Agrega boletos o alimentos para usarla.";
        }
        else if (EnDulceria(r))
        {
            var candidatas = r.Beneficio == "producto_gratis" ? piezas.Where(p => p.ProductoId == r.ProductoRegaloId).ToList() : piezas.ToList();
            porUnidades = r.Beneficio == "2x1" && r.AplicaA == "dulceria"
                ? candidatas.GroupBy(p => p.ProductoId).Sum(g => g.Count() / 2)
                : candidatas.Count;
            sinUnidades = r.Beneficio == "producto_gratis"
                ? $"Agrega {r.ProductoRegaloNombre ?? "el producto de la promoción"} a tu pedido para usarla."
                : r.Beneficio == "2x1" ? "Agrega dos piezas del mismo producto para usarla." : "Agrega alimentos a tu compra para usarla.";
        }
        else
        {
            porUnidades = asientos.Count / porUso;
            if (r.BoletosMax is short maxBoletos) porUnidades = Math.Min(porUnidades, Math.Max(0, maxBoletos / porUso - yaAplicados));
            sinUnidades = totalBoletos == 0
                ? "Esta promoción es para boletos."
                : $"Para poder usar esta promoción debes seleccionar por lo menos {porUso * (yaAplicados + 1)} asientos.";
        }

        var maximo = porUnidades;
        if (cupo is int restante) maximo = Math.Min(maximo, restante);
        if (folio?.UsosRestantes is int usosFolio) maximo = Math.Min(maximo, Math.Max(0, usosFolio - yaAplicados));
        if (maximo > 0 || yaAplicados > 0) return (Math.Max(0, maximo), null, folio);
        if (folio?.UsosRestantes == 0) return (0, "Tu folio ya no tiene usos disponibles.", folio);
        return (0, sinUnidades, folio);
    }

    /// <summary>Un folio de alimentos no sirve para boletos, ni al revés; «ambos» sirve para todo.</summary>
    private static bool UsoCompatible(string tipoUso, ReglaPromocion r) => tipoUso == "ambos" || r.AplicaA == "ambos" ||
        (tipoUso == "boletos" && !EnDulceria(r)) || (tipoUso == "alimentos" && EnDulceria(r));

    private static string PeriodoTexto(string? periodo) => periodo switch
    {
        "dia" => "hoy", "semana" => "esta semana", "mes" => "este mes", "semestre" => "este semestre", _ => "las veces permitidas"
    };

    /// <summary>Aplica un uso: toma los primeros asientos o piezas libres y devuelve su descuento.</summary>
    private static decimal Aplicar(ReglaPromocion r, List<UnidadBoleto> asientos, List<UnidadProducto> piezas, List<int> tomados,
        Dictionary<int, decimal> porAsiento, ref decimal dulceria)
    {
        var valor = r.Valor ?? 0m;
        if (Completa(r))
        {
            // Una vez sobre toda la compra: un porcentaje de cada asiento y pieza, o un monto que cubre asientos y luego alimentos.
            decimal restante = r.Beneficio == "monto_fijo" ? valor : decimal.MaxValue;
            decimal total = 0m;
            foreach (var a in asientos.ToList())
            {
                var d = r.Beneficio == "porcentaje" ? Redondear(a.Precio * valor / 100m) : Math.Min(a.Precio, restante);
                restante -= d;
                total += Sumar(porAsiento, a.AsientoId, d);
                tomados.Add(a.AsientoId);
                asientos.Remove(a);
            }
            foreach (var p in piezas.ToList())
            {
                var d = r.Beneficio == "porcentaje" ? Redondear(p.Precio * valor / 100m) : Math.Min(p.Precio, restante);
                restante -= d;
                dulceria += d;
                total += d;
                piezas.Remove(p);
            }
            return total;
        }
        if (EnDulceria(r))
        {
            if (r.Beneficio == "producto_gratis")
            {
                var regalo = piezas.First(p => p.ProductoId == r.ProductoRegaloId);
                piezas.Remove(regalo);
                dulceria += regalo.Precio;
                return regalo.Precio;
            }
            if (r.Beneficio == "2x1")
            {
                var par = piezas.GroupBy(p => p.ProductoId).First(g => g.Count() >= 2).Take(2).ToList();
                par.ForEach(p => piezas.Remove(p));
                var gratis = par.Min(p => p.Precio);
                dulceria += gratis;
                return gratis;
            }
            var pieza = piezas[0];
            piezas.RemoveAt(0);
            var descuento = Unitario(r.Beneficio, valor, pieza.Precio);
            dulceria += descuento;
            return descuento;
        }
        if (r.Beneficio == "2x1")
        {
            var par = asientos.Take(2).ToList();
            par.ForEach(a => { asientos.Remove(a); tomados.Add(a.AsientoId); });
            // El boleto más barato del par sale gratis; si cuestan lo mismo, el segundo.
            var gratis = par.OrderBy(a => a.Precio).ThenByDescending(a => par.IndexOf(a)).First();
            return Sumar(porAsiento, gratis.AsientoId, gratis.Precio);
        }
        var asiento = asientos[0];
        asientos.RemoveAt(0);
        tomados.Add(asiento.AsientoId);
        return Sumar(porAsiento, asiento.AsientoId, Unitario(r.Beneficio, valor, asiento.Precio));
    }

    private static decimal Unitario(string? beneficio, decimal valor, decimal precio) => beneficio switch
    {
        "porcentaje" => Redondear(precio * valor / 100m),
        "precio_fijo" => Math.Max(0m, precio - valor),
        "monto_fijo" => Math.Min(precio, valor),
        _ => 0m
    };

    private static decimal Sumar(Dictionary<int, decimal> porAsiento, int asientoId, decimal descuento)
    {
        porAsiento[asientoId] = porAsiento.GetValueOrDefault(asientoId) + descuento;
        return descuento;
    }

    private static decimal Redondear(decimal valor) => decimal.Round(valor, 2, MidpointRounding.AwayFromZero);

    private static PromocionEvaluada Evaluada(ReglaPromocion r, ContextoPromocion c, IReadOnlyDictionary<int, int> usados,
        IReadOnlyList<FolioPromocion> folios, int porUso, int cantidad, int maximo, string estado, string? motivo, decimal descuento,
        IReadOnlyList<int> asientos, int? folioId) =>
        new(r.PromocionId, r.Nombre, r.Tipo, r.Descripcion, r.Restricciones, r.NivelNombre, r.AplicaA, r.Beneficio, r.Valor,
            r.RequiereFolio && !r.Mastercard, r.Mastercard, porUso, cantidad, maximo,
            (r.RequiereFolio || r.Mastercard) && folioId is null ? null
                : UsosPorCompra(r, c, usados, folios.FirstOrDefault(f => f.FolioId == folioId)?.UsosRestantes),
            estado, motivo, descuento, asientos, folioId);

    /// <summary>
    /// Cuántas veces se puede elegir la promoción en una compra, como «2 disponibles» en cinepolis.com: lo que queda del cupo
    /// del socio (o de la tarjeta), el máximo de boletos de la promoción (un 2×1 con 4 boletos: 2 veces), los usos del folio
    /// y los asientos de una compra. No depende de los asientos ya elegidos. Nulo: sin límite conocido (alimentos sin cupo).
    /// </summary>
    internal static int? UsosPorCompra(ReglaPromocion r, ContextoPromocion c, IReadOnlyDictionary<int, int> usados, int? usosFolio)
    {
        var porUso = PorUso(r);
        if (porUso == 0) return 1;
        int? limite = null;
        int Menor(int valor) => limite is int actual ? Math.Min(actual, valor) : valor;
        if (r.Cupo is int cupo && (c.SocioId is not null || r.Mastercard)) limite = Menor(Math.Max(0, cupo - usados.GetValueOrDefault(r.PromocionId)));
        if (usosFolio is int folio) limite = Menor(folio);
        if (!EnDulceria(r))
        {
            if (r.BoletosMax is short maxBoletos) limite = Menor(maxBoletos / porUso);
            limite = Menor(ValidadorCheckout.MaxAsientos / porUso);
        }
        return limite;
    }
}
