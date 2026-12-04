using Cinepolis.Application;
using Cinepolis.Domain;

internal static class PruebasDulceria
{
    public static void Ejecutar()
    {
        var baseProducto = new EstrategiaPrecioProductoBase();
        var cotizador = new CalculadoraPrecioDulceriaContext([baseProducto,
            new EstrategiaSaboresPalomitasMaxExtra(), new EstrategiaPrecioCombo(baseProducto)]);
        var validador = new ValidadorSeleccionDulceria();
        var datos = new DatosCatalogo(null, true, new Dictionary<int,string>());

        // Importes sintéticos. El diferencial procede de los dos precios del mismo catálogo.
        decimal Diferencial(string nombre, decimal precio, decimal portada) => cotizador.Diferencial(
            new PrecioOpcionCatalogo(precio, null, null, null, portada, null, null, false, false,
                true, nombre, false, false));
        const decimal portadaTamano = 90m;
        ReglaDto[] reglas = [
            new(1,"Tamaño",1,1,[new(1,"Jumbo",Diferencial("Jumbo",77m,portadaTamano),null),
                new(2,"Para llevar",Diferencial("Para llevar",portadaTamano,portadaTamano),null)],"Palomitas","size",1),
            new(2,"Sabores",1,4,[new(10,"Mantequilla",0,null),new(11,"Caramelo",8,null),
                new(12,"Queso",12,null),new(13,"Mixto",4,null),new(14,"Adicional",3,null)],"Palomitas","flavor",1),
            new(3,"Hielos",0,1,[new(20,"Con hielo",0,null)],"Refresco","ingredient")
        ];
        var producto = new NormalizadorLimitesSaboresHandler().Normalizar(
            new ProductoDto(1,1,"Combo QA","combo",null,null,1,200m,reglas),datos);
        decimal Precio(params int[] ids) => cotizador.Calcular(producto,validador.Validar(producto,ids));
        void Esperar(decimal esperado, decimal actual)
        {
            if (esperado != actual) throw new Exception($"Se esperaba {esperado} en dulcería y se obtuvo {actual}.");
        }
        void Rechazar(params int[] ids)
        {
            try { Precio(ids); }
            catch (ConflictoCompra) { return; }
            throw new Exception($"Se aceptó una selección inválida: {string.Join(",",ids)}.");
        }

        Esperar(200m,Precio(2,10));             // Para llevar, mantequilla, sin elegir hielos.
        Esperar(187m,Precio(1,10));             // Jumbo con la misma selección.
        Esperar(199m,Precio(1,11,12));          // Dos sabores: solo el extra mayor.
        Esperar(212m,Precio(2,10,11,12,13));    // Cuatro sabores, un solo suplemento.
        Esperar(212m,Precio(2,10,11,12,13,20));
        Esperar(-5m,Diferencial("Jumbo",85m,portadaTamano)); // Otro catálogo.
        Rechazar(1); Rechazar(2); Rechazar(1,10,11,12); Rechazar(2,10,11,12,13,14);
        Rechazar(1,2,10); Rechazar(1,10,10); Rechazar(1,999);
        var agotado = producto with { Reglas = [reglas[0], reglas[1] with { Opciones =
            [new(10, "Mantequilla", 0, null, Disponible: false), new(11, "Caramelo", 8, null)] }] };
        foreach (var intento in new[] { (agotado, 10), (agotado with { Disponible = false }, 11) })
        {
            try { validador.Validar(intento.Item1, [1, intento.Item2]); }
            catch (ConflictoCompra) { continue; }
            throw new Exception("Se aceptó un producto o sabor agotado.");
        }
        ComprobarComposicion(datos);
        var magnum = new ProductoDto(6677, 1, "Combo Magnum®", "combo", "1 Magnum®", null, 20, 200m,
            [new(50, "Sabor", 1, 1, [new(51, "Magnum®", 0m, null), new(52, "Almendras", 2m, null)],
                "Selecciona el sabor de tu helado", "flavor")]);
        foreach (var sku in new[] { "23035", "18115" })
        {
            var normalizado = new NormalizadorCombosHandler().Normalizar(magnum,
                new(sku, true, new Dictionary<int, string> { [51] = "1783", [52] = "1782" }));
            Esperar(200m, cotizador.Calcular(normalizado, validador.Validar(normalizado, [51])));
            Esperar(200m, cotizador.Calcular(normalizado, validador.Validar(normalizado, [52])));
        }
        Console.WriteLine("PASS dulcería en memoria: tamaños, descuento regional, límites de sabores, máximo extra e hielos opcionales.");
    }

    private static void ComprobarComposicion(DatosCatalogo datos)
    {
        ReglaDto Bebida(int id, string nombre) => new(id, "Sabor", 1, 1,
            [new(id * 10, "Coca-Cola®", 0, null), new(id * 10 + 1, "Cereza", 0, null)], nombre, "flavor");
        var grupos = new[] { Bebida(1, "Personalizar Refresco Jumbo 1"), Bebida(2, "Selecciona tu Refresco jumbo 1"),
            Bebida(3, "Personalizar Refresco Jumbo 2"), Bebida(4, "Selecciona tu Refresco jumbo 2") };
        datos = datos with { SkuOpciones = grupos.SelectMany(r => r.Opciones).ToDictionary(o => o.OpcionId,
            o => o.Nombre == "Cereza" ? "22248" : "14118") };
        var combo = new ProductoDto(1, 1, "Combo Personalizado", "combo", "1 palomitas jumbo, 2 refrescos jumbo y 1 producto a elegir",
            null, 20, 100, grupos);
        var handler = new NormalizadorCombosHandler();
        var normalizado = handler.Normalizar(combo, datos);
        if (normalizado.Reglas.Length != 2 || normalizado.Reglas.Any(r => r.Opciones.Length != 1 || r.Opciones[0].Nombre != "Coca-Cola®"))
            throw new Exception("El combo duplicó las bebidas o permitió ICEE.");
        var reglaAgua = grupos[0] with { Opciones = [.. grupos[0].Opciones, new(99, "1.2 l", 0, null, Disponible: false)] };
        var datosAgua = datos with { SkuOpciones = new Dictionary<int, string>(datos.SkuOpciones) { [99] = "4334" } };
        var conAgua = handler.Normalizar(combo with { Reglas = [reglaAgua, .. grupos.Skip(1)] }, datosAgua);
        if (!conAgua.Reglas.SelectMany(r => r.Opciones).Any(o =>
                o is { OpcionId: 99, Nombre: "Agua Ciel® 1.2 L", Disponible: false }))
            throw new Exception("Se ocultó el agua catalogada o se cambió su disponibilidad.");
        var vip = handler.Normalizar(combo with { NombreProducto = "Arma tu Combo", Descripcion = "2 bebidas a elegir entre refresco o ICEE" }, datos);
        if (vip.Reglas.Length != 2 || vip.Reglas.Any(r => !r.Opciones.Any(o => o.Nombre == "Cereza")))
            throw new Exception("Se perdió la alternativa ICEE del combo que sí la incluye.");
        if (handler.Normalizar(combo with { Reglas = [grupos[0]] }, datos).Disponible)
            throw new Exception("Se permitió comprar el combo con un solo refresco configurable.");
    }
}
