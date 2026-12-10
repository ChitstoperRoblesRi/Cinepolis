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
        var validador = new ValidadorSeleccionDulceria();
        await using var db = await factory.OpenAsync(tiempo.Token);
        if (await db.ExecuteScalarAsync<string>("SHOW transaction_read_only") != "on")
            throw new InvalidOperationException("La prueba requiere PostgreSQL de solo lectura.");

        const string sql = """
            SELECT c.complejo_id, p.producto_id, p.api_id AS codigo_producto, d.catalogo_id, cd.nombre_categoria, d.disponibilidad,
                r.regla_id, o.opcion_id, o.api_id_opcion,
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
            ORDER BY c.complejo_id, p.producto_id, d.disponibilidad DESC, d.catalogo_id
            """;
        var esperado = (await db.QueryAsync<Fila>(new CommandDefinition(sql, new { complejo },
            cancellationToken: tiempo.Token))).ToLookup(f => f.ComplejoId);
        if (esperado.Count == 0) throw new Exception("La consulta de referencia no devolvió complejos con catálogo.");

        var totalProductos = 0;
        var totalOpciones = 0;
        var cotizables = 0;
        foreach (var cine in esperado)
        {
            var menu = await consulta.ListarAsync(cine.Key, tiempo.Token);
            var productos = menu.SelectMany(c => c.Productos.Concat(c.Combos)
                .Select(p => (Producto: p, Categoria: c.NombreCategoria))).ToDictionary(p => p.Producto.ProductoId);
            var referencia = cine.ToLookup(f => f.ProductoId);
            var componentesLocales = cine.Where(f => f.OpcionCatalogada && f.OpcionId.HasValue &&
                f.CodigoProducto is ComposicionNachosDulceria.CodigoNachos or ComposicionNachosDulceria.CodigoMaxicomboNachos)
                .ToLookup(f => (f.CatalogoId, f.OpcionId));
            if (!productos.Keys.ToHashSet().SetEquals(referencia.Select(g => g.Key)))
                throw new Exception($"Los productos del complejo {cine.Key} difieren de su catálogo.");

            foreach (var grupo in referencia)
            {
                var (producto, categoria) = productos[grupo.Key];
                var entrada = grupo.First();
                var filas = grupo.Where(f => f.CatalogoId == entrada.CatalogoId).ToArray();
                var reglas = filas.Where(f => f.ReglaId.HasValue && f.OpcionCatalogada).ToLookup(f => f.ReglaId!.Value);
                var origen = reglas.SelectMany(g => g).Where(f => f.OpcionId.HasValue).ToDictionary(f => f.OpcionId!.Value);
                var ids = producto.Reglas.SelectMany(r => r.Opciones).Select(o => o.OpcionId).ToArray();
                var disponible = entrada.Disponibilidad && (reglas.Count > 0 || filas.All(f => f.ReglaId is null)) &&
                    producto.Reglas.All(r => r.TamanosAplicables is not null || r.Opciones.Count(o => o.Disponible) >= Minimo(r));
                var contexto = $"{cine.Key}/{producto.ProductoId} {producto.NombreProducto}";
                Exigir(categoria == entrada.NombreCategoria && producto.CatalogoId == entrada.CatalogoId, contexto, "categoría o catálogo incorrectos");
                Exigir(producto.Disponible == disponible, contexto, "disponibilidad del producto incorrecta");
                Exigir(producto.Reglas.Select(r => r.ReglaId).Distinct().Count() == producto.Reglas.Length &&
                    ids.Distinct().Count() == ids.Length, contexto, "reglas u opciones repetidas");

                foreach (var regla in producto.Reglas)
                {
                    Exigir(regla.Min <= regla.Max, contexto, $"regla inválida {regla.ReglaId}");
                    Exigir(regla.Opciones.Select(o => o.Nombre.Replace("®", "").Replace("™", "").Trim())
                        .Distinct(StringComparer.OrdinalIgnoreCase).Count() == regla.Opciones.Length, contexto, $"etiquetas repetidas en {regla.ReglaId}");
                    Exigir(regla.Opciones.Select(o => o.Disponible).SequenceEqual(regla.Opciones.Select(o => o.Disponible).OrderDescending()),
                        contexto, $"opciones agotadas intercaladas en {regla.ReglaId}");
                    foreach (var opcion in regla.Opciones)
                    {
                        origen.TryGetValue(opcion.OpcionId, out var fila);
                        if (fila is null && regla.GrupoTitulo?.Contains("nachos", StringComparison.OrdinalIgnoreCase) == true)
                            fila = componentesLocales[(entrada.CatalogoId, opcion.OpcionId)].FirstOrDefault();
                        Exigir(fila is not null && (fila.ReglaId == Math.Abs(regla.ReglaId) || opcion.CodigoCatalogo == "20877") &&
                            fila.ApiIdOpcion == opcion.CodigoCatalogo && opcion.Disponible == fila.OpcionDisponible && (opcion.Disponible || opcion.Extra == 0m),
                            contexto, $"origen, disponibilidad o precio inválido de la opción {opcion.OpcionId}");
                        if (opcion.Disponible && opcion.CodigoCatalogo == "14160" && regla.TipoModificador == "extra" &&
                            producto.NombreProducto.Contains("combo", StringComparison.OrdinalIgnoreCase) &&
                            producto.NombreProducto.Contains("nachos", StringComparison.OrdinalIgnoreCase))
                            Exigir(regla.Min == 1 && opcion.EsPredeterminada && opcion.Extra == fila!.CargoCatalogo,
                                contexto, "el queso obligatorio perdió el precio local del catálogo");
                        if (regla.TipoModificador == "flavor" && producto.Estructura == "combo" && opcion.CodigoCatalogo is "275" or "4334" or "18793")
                            Exigir(opcion.Extra == 0m, contexto, "el agua incluida tiene recargo");
                    }
                    if (regla.SeleccionFija)
                        Exigir(regla is { Min: 1, Max: 1, TipoModificador: "size", Opciones: [{ Disponible: true, EsPredeterminada: true, Extra: 0m }] },
                            contexto, "presentación incluida incorrecta");
                }

                if (disponible)
                {
                    ValidarComponentes(producto, contexto);
                    var defaults = producto.Reglas.Where(r => r.TamanosAplicables is null).SelectMany(OpcionesIniciales).ToHashSet();
                    defaults.UnionWith(producto.Reglas.Where(r => r.TamanosAplicables is not null && r.Aplica(defaults)).SelectMany(OpcionesIniciales).ToArray());
                    var precio = calculadora.Calcular(producto, validador.Validar(producto, defaults.ToArray()));
                    Exigir(precio >= 0m, contexto, "la selección predeterminada tiene precio negativo");
                    cotizables++;
                }
                else if (entrada.Disponibilidad)
                {
                    var requisitos = producto.Reglas.Where(r => r.Opciones.Count(o => o.Disponible) < Minimo(r))
                        .Select(r => $"{r.GrupoTitulo} / {r.Titulo} ({r.ReglaId})");
                    Console.WriteLine($"Catálogo {contexto}: sin configuración comprable. {string.Join("; ", requisitos)}");
                }
                totalOpciones += ids.Length;
            }
            totalProductos += productos.Count;
            Console.WriteLine($"PASS catálogo {cine.Key}: {menu.Count} categorías, {productos.Count} productos, " +
                $"{productos.Values.Count(p => p.Producto.Disponible)} cotizables.");
        }
        Console.WriteLine($"PASS catálogo de solo lectura: {esperado.Count} complejos, {totalProductos} productos, " +
            $"{totalOpciones} opciones y {cotizables} cotizaciones verificadas.");
    }

    private static IEnumerable<int> OpcionesIniciales(ReglaDto regla) => regla.Opciones.Where(o => o.Disponible)
        .OrderByDescending(o => o.EsPredeterminada).ThenBy(o => o.Extra).Take(Minimo(regla)).Select(o => o.OpcionId);

    private static int Minimo(ReglaDto regla) =>
        Regex.IsMatch($"{regla.Titulo} {regla.GrupoTitulo}", @"\bhielos?\b", RegexOptions.IgnoreCase) ||
        (regla.Opciones.Length > 0 && regla.Opciones.All(o => Regex.IsMatch(o.Nombre, @"\bhielos?\b", RegexOptions.IgnoreCase))) ? 0 : regla.Min;

    private static void ValidarComponentes(ProductoDto producto, string contexto)
    {
        var sabores = producto.Reglas.Where(r => r.TipoModificador == "flavor").ToArray();
        switch (producto.CodigoCatalogo)
        {
            case "14089":
                Exigir(sabores.Length == 1 && producto.Reglas.Count(r => r.TipoModificador == "size") == 1 &&
                    producto.Reglas.Count(r => r.TipoModificador == "ingredient") == 1, contexto, "el refresco debe tener un tamaño, un sabor y una cantidad de hielo");
                break;
            case "14175":
                Exigir(sabores is [{ Max: 1 }], contexto, "los nachos individuales deben tener un solo sabor");
                break;
            case "18972":
                Exigir(sabores is [{ Max: 2, RepartirPorcion: true }] || sabores is [{ Max: 1 }, { Max: 1 }],
                    contexto, "el ICEE debe permitir dos sabores");
                break;
            case "29223":
                Exigir(producto.Reglas.Any(r => r.TipoModificador == "size") && sabores.Any(r => r.Opciones.Any(o => o.CodigoCatalogo == "29228")),
                    contexto, "el hot dog debe separar tamaño y sabor");
                break;
            case "15746" or "18595" or "15757" or "18163":
                var componentes = producto.CodigoCatalogo is "15746" or "18595" ? 3 : 5;
                Exigir(producto.Reglas.Select(r => r.GrupoTitulo).Distinct().Count() == componentes, contexto, "el combo contiene componentes duplicados o faltantes");
                break;
        }

        var bebidas = producto.CodigoCatalogo switch
        {
            "23035" or "14394" or "15211" or "15746" or "18595" => 1,
            "18115" or "18163" or "28356" or "27574" or "24935" or "26692" or "26447" or "18616" or "15757" => 2,
            "28358" or "28359" => 3,
            _ => 0
        };
        if (bebidas > 0)
            Exigir(producto.Reglas.Where(r => r.SeleccionFija).Select(r => r.GrupoTitulo).Distinct().Count() == bebidas,
                contexto, $"se esperaban {bebidas} bebidas incluidas");
    }

    private static void Exigir(bool condicion, string contexto, string mensaje)
    {
        if (!condicion) throw new Exception($"{contexto}: {mensaje}.");
    }

    private sealed record Fila(int ComplejoId, int ProductoId, string CodigoProducto, int CatalogoId, string NombreCategoria, bool Disponibilidad,
        int? ReglaId, int? OpcionId, string? ApiIdOpcion, decimal CargoCatalogo, bool OpcionDisponible, bool OpcionCatalogada);
}
