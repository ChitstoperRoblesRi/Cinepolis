using System.Text.Json;
using System.Text.RegularExpressions;
using Cinepolis.Application;
using Cinepolis.Domain;
using Cinepolis.Infrastructure;
using Dapper;
using Npgsql;

internal static class PruebaCatalogoLectura
{
    public static async Task Verificar(string config, int? complejo)
    {
        using var json = JsonDocument.Parse(await File.ReadAllTextAsync(config), new() { CommentHandling = JsonCommentHandling.Skip });
        var cs = new NpgsqlConnectionStringBuilder(json.RootElement.GetProperty("ConnectionStrings")
            .GetProperty("CinepolisDb").GetString()) { Options = "-c default_transaction_read_only=on" };
        using var tiempo = new CancellationTokenSource(TimeSpan.FromMinutes(2));
        await using var factory = new NpgsqlConnectionFactory(cs.ConnectionString);
        var calculadora = new CalculadoraPrecioDulceriaContext([new EstrategiaPrecioProductoBase(), new EstrategiaPrecioCombo()]);
        var consulta = new ConsultarDulceria(new DulceriaRepository(factory, calculadora));
        await using var db = await factory.OpenAsync(tiempo.Token);
        if (await db.ExecuteScalarAsync<string>("SHOW transaction_read_only") != "on")
            throw new InvalidOperationException("La prueba requiere PostgreSQL de solo lectura.");

        // Referencia de inventario. Incluye las filas inactivas y distingue opciones ajenas al catálogo.
        const string sql = """
            SELECT c.complejo_id, p.producto_id, d.catalogo_id, cd.nombre_categoria, d.disponibilidad,
                r.regla_id, r.grupo_titulo, r.grupo_orden, r.tipo_modificador, r.min_items, r.max_items, o.opcion_id, o.api_id_opcion,
                o.nombre_opcion, coalesce(o.es_default, false) AS es_default,
                coalesce(CASE WHEN d.precio_actual > 0 THEN m.precio_extra ELSE o.precio_adicional END, 0) AS cargo_catalogo,
                coalesce(m.activo, false) AS opcion_disponible,
                (o.opcion_id IS NULL OR m.opcion_id IS NOT NULL) AS opcion_catalogada
            FROM public.complejo c JOIN public.catalogo_complejo cc USING (complejo_id)
            JOIN public.detalle_catalogo d ON d.catalogo_id = cc.catalogo_id
            JOIN public.producto_dulceria p USING (producto_id)
            JOIN public.categoria_dulceria cd USING (categoria_id)
            LEFT JOIN public.modificador_regla r USING (producto_id)
            LEFT JOIN public.modificador_opcion o USING (regla_id)
            LEFT JOIN public.disponibilidad_modificador m ON m.opcion_id = o.opcion_id AND m.catalogo_id = cc.catalogo_id
            WHERE (@Complejo::int IS NULL OR c.complejo_id = @Complejo)
            ORDER BY c.complejo_id, p.categoria_id, p.producto_id, r.grupo_orden, r.regla_id, m.precio_extra DESC, o.opcion_id
            """;
        var esperado = (await db.QueryAsync<Fila>(new CommandDefinition(sql, new { complejo },
            cancellationToken: tiempo.Token))).ToLookup(f => f.ComplejoId);
        if (esperado.Count == 0) throw new Exception("La consulta de referencia no devolvió complejos con catálogo.");

        var totalProductos = 0;
        var totalCategorias = 0;
        var totalOpciones = 0;
        var refrescosIncluidos = 0;
        foreach (var cine in esperado)
        {
            var menu = await consulta.ListarAsync(cine.Key, tiempo.Token);
            var productos = menu.SelectMany(c => c.Productos.Concat(c.Combos)
                .Select(p => (Producto: p, Categoria: c.NombreCategoria))).ToDictionary(p => p.Producto.ProductoId);
            var referencia = cine.ToLookup(f => f.ProductoId);
            if (!productos.Keys.ToHashSet().SetEquals(referencia.Select(g => g.Key)))
                throw new Exception($"Los productos del complejo {cine.Key} difieren de su catálogo.");

            foreach (var grupo in referencia)
            {
                var (producto, categoria) = productos[grupo.Key];
                var entrada = grupo.OrderByDescending(f => f.Disponibilidad).ThenBy(f => f.CatalogoId).First();
                var filasCatalogo = grupo.Where(f => f.CatalogoId == entrada.CatalogoId).ToArray();
                var reglas = filasCatalogo.Where(f => f.ReglaId.HasValue && f.OpcionCatalogada)
                    .ToLookup(f => f.ReglaId!.Value);
                var disponible = entrada.Disponibilidad && (reglas.Count > 0 || filasCatalogo.All(f => f.ReglaId is null));
                var esPaquete = producto.Estructura == "combo" &&
                    (producto.NombreProducto.Contains("combo", StringComparison.OrdinalIgnoreCase) || producto.NombreProducto.Contains(" + "));
                var idsReglas = producto.Reglas.Select(r => r.ReglaId).ToHashSet();
                var reglasDeOrigen = idsReglas.Select(Math.Abs).ToHashSet();
                if (categoria != entrada.NombreCategoria || producto.Disponible != disponible ||
                    producto.Reglas.Length != idsReglas.Count || reglasDeOrigen.Any(id => !reglas.Contains(id)))
                    throw new Exception($"Categoría, disponibilidad o reglas incorrectas en {cine.Key}/{grupo.Key}.");
                var idsOpciones = producto.Reglas.SelectMany(r => r.Opciones).Select(o => o.OpcionId).ToArray();
                if (idsOpciones.Length != idsOpciones.Distinct().Count())
                    throw new Exception($"Opciones repetidas en {cine.Key}/{grupo.Key}.");

                var omitidas = reglas.Where(g => !reglasDeOrigen.Contains(g.Key)).ToArray();
                foreach (var omitida in omitidas)
                {
                    var original = omitida.First();
                    var copiaNumerada = reglas.Any(r => idsReglas.Contains(r.Key) && r.Any(f => f.OpcionDisponible) &&
                        string.Equals(r.First().GrupoTitulo, original.GrupoTitulo + " 1", StringComparison.OrdinalIgnoreCase));
                    if (!copiaNumerada && (!esPaquete || (omitida.Any(f => f.OpcionDisponible) &&
                        !reglas.Any(r => idsReglas.Contains(r.Key) && r.First().GrupoTitulo == original.GrupoTitulo &&
                            r.First().GrupoOrden == original.GrupoOrden && r.First().TipoModificador == original.TipoModificador))))
                        throw new Exception($"Desapareció una regla del catálogo en {cine.Key}/{grupo.Key}/{omitida.Key}.");
                }

                foreach (var regla in producto.Reglas)
                {
                    var filas = reglas[Math.Abs(regla.ReglaId)];
                    var opciones = filas.Where(f => f.OpcionId.HasValue).ToArray();
                    var origen = filas.First();
                    if (esPaquete && origen.TipoModificador == "flavor" &&
                        origen.GrupoTitulo?.Contains("hot dog", StringComparison.OrdinalIgnoreCase) == true && opciones.Any(EsTamanoDeHotDog))
                        opciones = opciones.Where(o => EsTamanoDeHotDog(o) == (regla.TipoModificador == "size")).ToArray();
                    if (producto.CodigoCatalogo == "15746" && regla.TipoModificador == "size" &&
                        producto.Descripcion?.Contains("palomitas para llevar", StringComparison.OrdinalIgnoreCase) == true &&
                        origen.GrupoTitulo?.Contains("palomitas", StringComparison.OrdinalIgnoreCase) == true && opciones.Any(o => o.ApiIdOpcion == "16514"))
                        opciones = opciones.Where(o => o.ApiIdOpcion == "16514").ToArray();
                    var esRefrescoIncluido = esPaquete && Regex.IsMatch(regla.GrupoTitulo ?? "", @"^(?:Refresco|Bebida)(?: \d+)?$");
                    var hielo = esRefrescoIncluido && opciones.Length > 0 &&
                        opciones.All(o => o.NombreOpcion!.Contains("hielo", StringComparison.OrdinalIgnoreCase));
                    if (esRefrescoIncluido && !hielo && regla.TipoModificador is "size" or "flavor")
                        opciones = opciones.Where(o => !EsIcee(o) && (regla.TipoModificador == "size" ||
                            !o.NombreOpcion!.Contains("hielo", StringComparison.OrdinalIgnoreCase))).ToArray();
                    var minimo = regla.SaboresPalomitas ? Math.Min(filas.First().MinItems!.Value, 1) : hielo ? 0 : filas.First().MinItems;
                    var maximo = regla.MaximosPorTamano is { Count: > 0 } limites
                        ? Math.Max(filas.First().MaxItems!.Value, limites.Values.Max()) :
                        hielo ? Math.Min(filas.First().MaxItems!.Value, 1) : filas.First().MaxItems;
                    if (regla.SeleccionFija)
                    {
                        // Se acepta la presentación predeterminada de este catálogo y se conserva su ID de venta.
                        var elegido = opciones.Where(o => o.OpcionDisponible).OrderByDescending(o => o.EsDefault).FirstOrDefault();
                        if (!esRefrescoIncluido || regla.TipoModificador != "size" || elegido is null ||
                            regla.Opciones.Length != 1 || regla.Opciones[0].Extra != 0m)
                            throw new Exception($"Tamaño incluido incorrecto en {cine.Key}/{grupo.Key}/{regla.ReglaId}.");
                        opciones = [elegido];
                        minimo = maximo = 1;
                        refrescosIncluidos++;
                    }
                    if (esPaquete)
                    {
                        var disponibles = opciones.Where(o => o.OpcionDisponible).Select(o => EtiquetaEsperada(o, producto, regla).Trim())
                            .ToHashSet(StringComparer.OrdinalIgnoreCase);
                        opciones = opciones.Where(o => o.OpcionDisponible || !disponibles.Contains(EtiquetaEsperada(o, producto, regla).Trim())).ToArray();
                    }
                    if (regla.Min != minimo || regla.Max != maximo ||
                        !regla.Opciones.Select(o => (o.OpcionId, o.Nombre, o.EsPredeterminada, o.Disponible))
                            .SequenceEqual(opciones.Select(o => (o.OpcionId!.Value, EtiquetaEsperada(o, producto, regla),
                                regla.SeleccionFija || o.EsDefault, o.OpcionDisponible))))
                        throw new Exception($"Opciones o límites incorrectos en {cine.Key}/{grupo.Key}/{regla.ReglaId}.");
                    if (producto.Estructura == "combo" && regla.TipoModificador == "flavor" &&
                        regla.Opciones.Any(o => (o.CodigoCatalogo is "275" or "4334" or "18793" ||
                            (esPaquete && o.CodigoCatalogo == "18791")) && o.Extra != 0))
                        throw new Exception($"El agua incluida tiene un cargo en {cine.Key}/{grupo.Key}/{regla.ReglaId}.");
                    if (regla.BebidaConCerveza && regla.TipoModificador == "flavor" &&
                        regla.Opciones.Any(o => (o.CodigoCatalogo is "17169" or "24975" or "26983") && o.Extra != 0))
                        throw new Exception($"Una bebida incluida del combo tiene un cargo en {cine.Key}/{grupo.Key}/{regla.ReglaId}.");
                    if (producto.CodigoCatalogo is "23035" or "18115" && regla.TipoModificador == "flavor" &&
                        regla.Opciones.Any(o => (o.CodigoCatalogo is "1782" or "1783") && o.Extra != 0))
                        throw new Exception($"Classic y Almendras deben estar incluidos en el Combo Magnum de {cine.Key}.");
                    if (producto.CodigoCatalogo == "16896" && regla.GrupoTitulo?.Contains("hot dog", StringComparison.OrdinalIgnoreCase) == true &&
                        (regla.Opciones.Any(o => o.Extra != 0) || (regla.TipoModificador == "flavor" && opciones.Any(EsTamanoDeHotDog))))
                        throw new Exception($"El hot dog del Combo Snickers debe separar tamaño y sabor sin recargo en {cine.Key}.");
                    if (esPaquete && regla is { TipoModificador: "extra", Min: 0 } &&
                        producto.Reglas.Where(r => r.Opciones.Length == 0 || r.Opciones.Any(o => o.Disponible))
                            .Select(r => r.GrupoTitulo).Distinct().Skip(1).Any() &&
                        !regla.Opciones.Select(o => o.Extra)
                            .SequenceEqual(opciones.Select(f => f.OpcionDisponible ? f.CargoCatalogo : 0m)))
                        throw new Exception($"Se alteró el precio de un extra en {cine.Key}/{grupo.Key}/{regla.ReglaId}.");
                    totalOpciones += opciones.Length;
                }
                ValidarBebidas(producto, cine.Key);
            }
            totalProductos += productos.Count;
            totalCategorias += menu.Count;
            Console.WriteLine($"PASS catálogo {cine.Key}: {menu.Count} categorías, {productos.Count} productos.");
        }
        Console.WriteLine($"PASS catálogo de solo lectura: {esperado.Count} complejos, {totalCategorias} categorías en total, " +
            $"{totalProductos} fichas de producto, {totalOpciones} opciones y {refrescosIncluidos} tamaños de refresco incluidos.");
    }

    private static bool EsIcee(Fila fila) => fila.ApiIdOpcion is "22248" or "22249" or "22255" or "26582" or
        "17866" or "19235" or "24099" or "18972" or "18976" or "18979" or "18982" or "26581" or "28712" or "21722" ||
        Regex.IsMatch(fila.NombreOpcion ?? "", @"\b(?:icee|ice\s+gd)\b", RegexOptions.IgnoreCase);

    private static bool EsTamanoDeHotDog(Fila fila) => fila.ApiIdOpcion is "25840" or "25841" or "25851" or "25852";

    private static void ValidarBebidas(ProductoDto producto, int complejo)
    {
        var esperados = producto.CodigoCatalogo switch
        {
            "23035" or "14394" or "15211" => 1,
            "18115" or "28356" or "27574" or "24935" or "26692" or "26447" or "18616" => 2,
            "28358" or "28359" => 3,
            _ => 0
        };
        if (esperados == 0 || !producto.Disponible) return;
        var refrescos = producto.Reglas.Where(r => r.SeleccionFija).ToArray();
        if (refrescos.Length != esperados || refrescos.Select(r => r.GrupoTitulo).Distinct().Count() != esperados)
            throw new Exception($"Se esperaban {esperados} refrescos incluidos en {complejo}/{producto.ProductoId} y se obtuvieron {refrescos.Length}.");
    }

    private static string EtiquetaEsperada(Fila fila, ProductoDto producto, ReglaDto regla) => (regla.TipoModificador, fila.ApiIdOpcion) switch
    {
        ("size", "18446" or "14089" or "21491") => "Jumbo",
        ("size", "16514") => "Para llevar",
        ("size", "14175") => "Grandes",
        ("size", "25840" or "25851") => "Chico",
        ("size", "25841" or "25852") => "Jumbo",
        ("size" or "flavor", "275") => "Agua Ciel® 1 lt",
        ("flavor", "18791") => "Agua Ciel® 1 lt",
        ("size" or "flavor", "1783") => "Classic",
        ("size", "15973") when producto.CodigoCatalogo == "16454" => "M&M®",
        ("size" or "flavor", "21213") => "M&M's®",
        ("size" or "flavor", "8138") => "Oreo®",
        ("size", "18972") when producto.CodigoCatalogo == "17504" => "Grande",
        ("size", "22262" or "26160" or "26169" or "26442") when regla.SeleccionFija => "Jumbo",
        _ => fila.NombreOpcion!
    };

    private sealed record Fila(int ComplejoId, int ProductoId, int CatalogoId, string NombreCategoria, bool Disponibilidad,
        int? ReglaId, string? GrupoTitulo, int? GrupoOrden, string? TipoModificador, int? MinItems, int? MaxItems,
        int? OpcionId, string? ApiIdOpcion, string? NombreOpcion, bool EsDefault, decimal CargoCatalogo, bool OpcionDisponible, bool OpcionCatalogada);
}
