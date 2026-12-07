using System.Text.Json;
using Cinepolis.Application;
using Cinepolis.Domain;
using Cinepolis.Infrastructure;
using Dapper;
using Npgsql;

internal static class PruebaCatalogoLectura
{
    // No inicia la API ni sus tareas en segundo plano. PostgreSQL impide escrituras en esta sesión.
    public static async Task Verificar(string config, int complejo)
    {
        using var json = JsonDocument.Parse(await File.ReadAllTextAsync(config), new() { CommentHandling = JsonCommentHandling.Skip });
        var cs = new NpgsqlConnectionStringBuilder(json.RootElement.GetProperty("ConnectionStrings")
            .GetProperty("CinepolisDb").GetString()) { Options = "-c default_transaction_read_only=on" };
        using var tiempo = new CancellationTokenSource(TimeSpan.FromMinutes(2));
        await using var factory = new NpgsqlConnectionFactory(cs.ConnectionString);
        var basePrecio = new EstrategiaPrecioProductoBase();
        var repo = new DulceriaRepository(factory, new NormalizadorCatalogo([new NormalizadorCapacidadesHandler(),
            new NormalizadorTamanosEstandarHandler(), new NormalizadorCombosHandler(), new NormalizadorEtiquetasPasoHandler(),
            new NormalizadorLimitesSaboresHandler()]), new CalculadoraPrecioDulceriaContext([basePrecio,
            new EstrategiaSaboresPalomitasMaxExtra(), new EstrategiaPrecioCombo(basePrecio)]));
        var (_, productos) = await repo.CatalogoAsync(complejo, tiempo.Token);
        if (productos.Count == 0) throw new Exception("Catálogo vacío.");
        await using var db = await factory.OpenAsync(tiempo.Token);
        var inventario = (await db.QueryAsync<Stock>(new CommandDefinition("""
            SELECT d.catalogo_id, r.producto_id, m.opcion_id, m.activo
            FROM public.catalogo_complejo c
            JOIN public.detalle_catalogo d USING (catalogo_id)
            JOIN public.modificador_regla r USING (producto_id)
            JOIN public.modificador_opcion o USING (regla_id)
            JOIN public.disponibilidad_modificador m ON m.catalogo_id = d.catalogo_id AND m.opcion_id = o.opcion_id
            WHERE c.complejo_id = @Complejo
            """, new { complejo }, cancellationToken: tiempo.Token)))
            .ToDictionary(s => (s.CatalogoId, s.ProductoId, s.OpcionId), s => s.Activo);
        foreach (var p in productos)
        {
            if (complejo == 6 && p.ProductoId == 6691)
            {
                var sabores = p.Reglas.Where(r => r.TipoModificador == "flavor").ToArray();
                if (sabores.Length != 1 || sabores[0].Min != 1 || sabores[0].Max != 1 ||
                    !sabores[0].Opciones.Any(o => o.Nombre.Contains("Doritos", StringComparison.OrdinalIgnoreCase)))
                    throw new Exception("Nachos debe ofrecer un único selector obligatorio de sabor.");
            }
            if (complejo == 6 && p.ProductoId is 6685 or 6733)
            {
                var tamanos = p.Reglas.Single(r => r.TipoModificador == "size").Opciones;
                if (p.ProductoId == 6685 &&
                    (tamanos.Single(o => o.EsPredeterminada).Nombre != "Jumbo" ||
                     p.Precio + tamanos.Single(o => o.Nombre == "Jumbo").Extra != 98m ||
                     p.Precio + tamanos.Single(o => o.Nombre == "Chico").Extra != 75m ||
                     p.Reglas.Count(r => r.Titulo == "Cantidad de hielo" && r.Min == 0 && r.Max == 1) != 1 ||
                     p.Reglas.Count(r => r.TipoModificador == "ingredient" &&
                         r.Opciones.Any(o => o.Nombre.Contains("hielo", StringComparison.OrdinalIgnoreCase))) != 1))
                    throw new Exception("Refresco debe ofrecer Jumbo por defecto, Chico a $75 y un solo grupo de hielo.");
                if (p.ProductoId == 6733 &&
                    (p.Precio + tamanos.Single(o => o.Nombre.Equals("600 ml", StringComparison.OrdinalIgnoreCase)).Extra != 37m ||
                     p.Precio + tamanos.Single(o => o.Nombre == "Agua Ciel® 1 lt").Extra != 40m))
                    throw new Exception("Los precios del agua de 600 ml y de 1 litro son incorrectos.");
            }
            if (complejo == 6 && p.ProductoId == 6722)
            {
                var mitades = p.Reglas.Where(r => r.TipoModificador == "flavor").ToArray();
                if (mitades.Length != 2 || !mitades[0].Titulo.Contains("primera mitad") ||
                    !mitades[1].Titulo.Contains("segunda mitad") ||
                    !mitades[0].Opciones.Select(o => (o.Nombre, o.Disponible)).ToHashSet()
                        .SetEquals(mitades[1].Opciones.Select(o => (o.Nombre, o.Disponible))))
                    throw new Exception("El ICEE de Acaya debe ofrecer dos mitades con el mismo surtido.");
            }
            if (complejo == 6 && p.ProductoId == 11623 &&
                (p.Reglas.Single(r => r.TipoModificador == "size").Opciones.Length != 2 ||
                    p.Reglas.Single(r => r.TipoModificador == "flavor").Opciones.Length != 4))
                throw new Exception("El Hot Dog Individual debe separar tamaño y preparación.");
            if (complejo == 6 && p.ProductoId == 6720)
            {
                var reglas = p.Reglas.Where(r => r.GrupoTitulo == "Nachos").ToArray();
                var sabor = reglas.Single(r => r.TipoModificador == "flavor").Opciones.Single(o => o.Nombre == "Doritos® Nacho");
                var extra = reglas.Single(r => r.TipoModificador == "extra");
                foreach (var tamano in reglas.Single(r => r.TipoModificador == "size").Opciones)
                {
                    var esperado = tamano.Nombre.Equals("Chicos", StringComparison.OrdinalIgnoreCase) ? 18m : 20m;
                    if (sabor.ExtraAplicable(new HashSet<int> { tamano.OpcionId }) != esperado)
                        throw new Exception("El diferencial Doritos no corresponde al tamaño elegido.");
                }
                if (extra.Min != 1 || !extra.Opciones.Any(o => o.EsPredeterminada && o.Extra == 22m && o.Disponible))
                    throw new Exception("El Combo Nachos debe incluir la selección obligatoria de queso de $22.");
            }
            if (complejo == 6 && p.ProductoId == 6707)
            {
                var tamanos = p.Reglas.Single(r => r.GrupoTitulo == "Hot dog" && r.TipoModificador == "size").Opciones;
                var sabores = p.Reglas.Single(r => r.GrupoTitulo == "Hot dog" && r.TipoModificador == "flavor").Opciones;
                if (tamanos.Length != 2 || tamanos.Concat(sabores).Any(o => o.Extra != 0m || o.PrecioVariante.HasValue) ||
                    sabores.Any(o => o.Nombre is "Hot dog chico" or "Hot dog jumbo" or "Hot Dog Chico" or "Hot Dog Jumbo") ||
                    !sabores.Any(o => o.Nombre.Equals("Hot dog tradicional", StringComparison.OrdinalIgnoreCase) &&
                        o.Disponible && o.ImagenUrl?.EndsWith("/salchicha_icon.png", StringComparison.Ordinal) == true))
                    throw new Exception("El combo Snickers debe incluir tamaño y preparación sin recargo y mostrar la imagen del tradicional.");
            }
            if (complejo == 6 && p.ProductoId == 6675)
            {
                var vasos = p.Reglas.Where(r => r.GrupoTitulo?.StartsWith("ICEE") == true).ToLookup(r => r.GrupoTitulo);
                if (vasos.Count != 2 || vasos.Any(vaso =>
                    vaso.Count(r => r.TipoModificador == "flavor" && r.Titulo.Contains("MITAD") && r.Min == 1 && r.Max == 1) != 2 ||
                    vaso.Single(r => r.TipoModificador == "size").Opciones.Single().Nombre != "Grande" ||
                    vaso.Any(r => r.TipoModificador == "extra" && (r.Min != 0 || r.Max != r.Opciones.Length))))
                    throw new Exception("El combo debe ofrecer dos ICEE Grandes con dos mitades y todos sus toppings.");
            }
            if (complejo == 6 && p.ProductoId == 6673)
            {
                var tamanos = p.Reglas.Where(r => r.BloquePalomitas.HasValue && r.TipoModificador == "size")
                    .SelectMany(r => r.Opciones).ToArray();
                var tipo = p.Reglas.Single(r => r.Titulo == "TIPO DE HOT DOG").Opciones.Single();
                var tradicional = p.Reglas.Single(r => r.Titulo == "SELECCIONA LA PREPARACIÓN").Opciones
                    .Single(o => o.Nombre.Equals("Hot dog tradicional", StringComparison.OrdinalIgnoreCase));
                if (tamanos.Length != 1 || !tamanos[0].Nombre.Equals("Para llevar", StringComparison.OrdinalIgnoreCase)
                    || !tamanos[0].Disponible || string.IsNullOrWhiteSpace(tipo.ImagenUrl)
                    || tradicional.ImagenUrl?.EndsWith("/salchicha_icon.png", StringComparison.Ordinal) != true)
                    throw new Exception("El Combo Clásico debe mostrar Para llevar y las imágenes del tipo y del sabor del hot dog.");
            }
            foreach (var r in p.Reglas)
            foreach (var o in r.Opciones.Where(o => o.OpcionId > 0))
            {
                if (inventario.TryGetValue((p.CatalogoId!.Value, p.ProductoId, o.OpcionId), out var activo) &&
                    activo == o.Disponible) continue;
                if (p.ProductoId == 6722 && r.Titulo.Contains("segunda mitad") &&
                    p.Reglas.Where(primera => primera.Titulo.Contains("primera mitad")).SelectMany(primera => primera.Opciones)
                        .Any(sabor => sabor.Nombre == o.Nombre &&
                            inventario.TryGetValue((p.CatalogoId.Value, p.ProductoId, sabor.OpcionId), out var activoOriginal) &&
                            activoOriginal == o.Disponible)) continue;
                throw new Exception($"La opción {o.OpcionId} no corresponde al inventario de {p.NombreProducto}.");
            }
            var ids = p.Reglas.SelectMany(r => r.Opciones).Select(o => o.OpcionId).ToArray();
            if (ids.Length != ids.Distinct().Count()) throw new Exception("Opción duplicada en " + p.NombreProducto);
            if (!p.NombreProducto.Contains("combo", StringComparison.OrdinalIgnoreCase)) continue;
            Console.WriteLine($"{p.ProductoId} {p.NombreProducto} | {string.Join(", ", p.Reglas.Select(r => r.GrupoTitulo).Distinct())}");
            if (p.NombreProducto.Contains("Personalizado") && p.Descripcion?.Contains("Refrescos Jumbo") == true)
            {
                var refrescos = p.Reglas.Where(r => r.GrupoTitulo!.StartsWith("Refresco") && r.TipoModificador == "flavor").ToArray();
                if (!p.Descripcion.Contains($"{refrescos.Length} Refrescos Jumbo") || refrescos.SelectMany(r => r.Opciones)
                    .Any(o => o.Nombre.Contains("Icee", StringComparison.OrdinalIgnoreCase) || o.Nombre.StartsWith("Ice Gd")))
                    throw new Exception("Composición incorrecta en " + p.NombreProducto);
                if (complejo == 6 && p.ProductoId is 6729 or 6671 or 6690)
                {
                    var opciones = p.Reglas.Single(r => r.GrupoTitulo == "Producto personalizado" && r.TipoModificador == "flavor").Opciones;
                    if (opciones.Length < 4 || !opciones[0].EsPredeterminada ||
                        !opciones[1].Nombre.Contains("Cereza") || !opciones[2].Nombre.Contains("Frambuesa Azul") ||
                        !opciones.Any(o => o.Nombre == "Chico") ||
                        opciones.Any(o => o.Extra != (o.Nombre.Contains("Fuze Tea", StringComparison.OrdinalIgnoreCase) ? 5m : 0m)))
                        throw new Exception("Orden o recargos incorrectos en la selección personalizada.");
                }
            }
        }
        Console.WriteLine($"PASS catálogo del complejo {complejo}, {productos.Count} productos y " +
            $"{productos.SelectMany(p => p.Reglas).SelectMany(r => r.Opciones).Count(o => !o.Disponible)} opciones agotadas.");
    }

    private sealed record Stock(int CatalogoId, int ProductoId, int OpcionId, bool Activo);
}
