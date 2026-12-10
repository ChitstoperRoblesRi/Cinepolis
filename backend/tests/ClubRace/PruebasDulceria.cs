using Cinepolis.Application;
using Cinepolis.Domain;

internal static class PruebasDulceria
{
    public static void Ejecutar()
    {
        var cotizador = new CalculadoraPrecioDulceriaContext([new EstrategiaPrecioProductoBase(), new EstrategiaPrecioCombo()]);
        var validador = new ValidadorSeleccionDulceria();

        var simple = cotizador.Proyectar(new ProductoDto(1, 1, "Refresco", "simple", null, null, 1, 100m,
            [
                new(1, "Tamaño", 1, 1, [new(1, "Jumbo", 20m, null, EsPredeterminada: true),
                    new(2, "Mediano", 10m, null), new(3, "Grande", 120m, null),
                    new(10, "Chico", 8m, null, Disponible: false, EsPredeterminada: true)], "Bebida", "size"),
                new(2, "Cantidad de hielo", 1, 1, [new(4, "Poco hielo", 0m, null)], "Bebida", "ingredient")
            ]));
        Esperar(100m, Precio(simple, 1));
        Esperar(90m, Precio(simple, 2, 4));
        Esperar(120m, Precio(simple, 3));
        Rechazar(simple, 10);

        var combo = cotizador.Proyectar(new ProductoDto(2, 4, "Combo", "combo", null, null, 1, 250m,
            [
                new(3, "Refresco", 1, 1, [new(5, "Coca-Cola", 90m, null), new(6, "Fuze Tea", 115m, null),
                    new(11, "Sprite", 80m, null, Disponible: false)], "Refresco", "flavor"),
                new(4, "Sabores", 1, 2, [new(7, "Mantequilla", 10m, null), new(8, "Caramelo", 15m, null),
                    new(9, "Queso", 30m, null)], "Palomitas", "flavor")
            ]));
        Esperar(250m, Precio(combo, 5, 7));
        Esperar(300m, Precio(combo, 6, 8, 9));

        Rechazar(combo, 6);
        Rechazar(combo, 6, 7, 8, 9);
        Rechazar(combo, 6, 7, 7);
        Rechazar(combo, 6, 999);
        Rechazar(combo, 11, 7);
        Rechazar(combo with { Disponible = false }, 6, 7);

        var cuates = cotizador.Proyectar(new ProductoDto(20, 4, "Combo Cuates", "combo", null, null, 6, 298m,
            [
                new(20, "Tamaño", 1, 1, [new(21, "Para Llevar", 13m, null, EsPredeterminada: true, CodigoCatalogo: "16514"),
                    new(22, "Palomitas", 0m, null, CodigoCatalogo: "18446")], "Palomitas", "size"),
                new(21, "Sabores", 1, 4, [new(23, "Mantequilla", 0m, null), new(24, "Caramelo", 25m, null),
                    new(25, "Takis Fuego", 25m, null), new(26, "Cheddar", 10m, null)], "Palomitas", "flavor"),
                new(22, "Sabor", 1, 1, [new(27, "Coca-Cola", 0m, null), new(28, "Agua Embotellada", 40m, null, CodigoCatalogo: "275"),
                    new(29, "Fuze Tea", 5m, null), new(30, "1.2 l", 40m, null, Disponible: false, CodigoCatalogo: "4334")], "Refresco", "flavor")
            ]));
        if (cuates.Reglas[0].Opciones[1].Nombre != "Jumbo" || cuates.Reglas[2].Opciones[1].Nombre != "Agua Ciel® 1 lt")
            throw new Exception("Las presentaciones deben conservar sus identificadores con la etiqueta de la opción oficial.");
        Esperar(298m, Precio(cuates, 21, 23, 27));
        Esperar(298m, Precio(cuates, 21, 23, 28));
        Esperar(303m, Precio(cuates, 21, 23, 29));
        Esperar(285m, Precio(cuates, 22, 23, 28));
        Esperar(310m, Precio(cuates, 22, 24, 25, 28));
        Esperar(323m, Precio(cuates, 21, 23, 24, 25, 26, 28));
        Rechazar(cuates, 22, 23, 24, 25, 28);
        Rechazar(cuates, 21, 23, 30);

        var catalogoClasico = new ProductoDto(6673, 4, "Combo Clásico", "combo",
            "1 palomitas para llevar (285 gr), 1 refresco jumbo (1.2 ltr) y 1 hot dog.", null, 20, 278m,
            [
                new(29756, "Tamaño", 1, 1,
                    [new(134293, "Para Llevar", 0m, null, Disponible: false, CodigoCatalogo: "16514")],
                    "Selecciona el sabor de tus palomitas", "size", OrdenGrupo: 1),
                new(29758, "Tamaño", 1, 1,
                    [new(134303, "Refresco", 0m, null, Disponible: false, CodigoCatalogo: "14089")],
                    "Selecciona el sabor de tu refresco", "size", OrdenGrupo: 1),
                new(29761, "Selecciona la presentación", 1, 1,
                    [new(134317, "Hot Dog", 0m, null, Disponible: false, CodigoCatalogo: "25839")],
                    "Selecciona el tamaño de tu hot dog", "size", OrdenGrupo: 1),
                new(29762, "Elige el tamaño", 1, 1,
                    [new(134318, "Chico", 0m, null, Disponible: false, CodigoCatalogo: "25840")],
                    "Selecciona el tamaño de tu hot dog", "ingredient", OrdenGrupo: 1),
                new(52149, "Tamaño", 1, 1,
                    [new(235516, "Para Llevar", 0m, null, EsPredeterminada: true, CodigoCatalogo: "16514")],
                    "Selecciona tu Palomitas para llevar", "size", OrdenGrupo: 1),
                new(52150, "Sabor", 1, 4,
                    [new(235517, "Mantequilla", 0m, null, EsPredeterminada: true, CodigoCatalogo: "16560")],
                    "Selecciona tu Palomitas para llevar", "flavor", OrdenGrupo: 1),
                new(52151, "Tamaño", 1, 1,
                    [new(235524, "Selección bebidas cb ref jumbo", 0m, null, EsPredeterminada: true, CodigoCatalogo: "21491")],
                    "Selecciona tu Selección bebidas cb ref jumbo", "size", OrdenGrupo: 1),
                new(52152, "Sabor", 1, 1, [new(235525, "Coca-Cola®", 0m, null, EsPredeterminada: true),
                    new(235533, "Agua Embotellada", 40m, null, CodigoCatalogo: "275")],
                    "Selecciona tu Selección bebidas cb ref jumbo", "flavor", OrdenGrupo: 1),
                new(52153, "Sabor", 0, 1, [new(235540, "Hielo Regular", 0m, null)],
                    "Selecciona tu Selección bebidas cb ref jumbo", "ingredient", OrdenGrupo: 1),
                new(52154, "Tamaño", 1, 1,
                    [new(235543, "Hot Dog Individual", 0m, null, EsPredeterminada: true, CodigoCatalogo: "29223")],
                    "Selecciona tu Hot dog individual", "size", OrdenGrupo: 1),
                new(52155, "Sabor", 1, 1,
                    [new(235544, "Chico", 0m, null, Disponible: false, EsPredeterminada: true, CodigoCatalogo: "25840"),
                    new(235545, "Jumbo", 12m, null, CodigoCatalogo: "25841"),
                    new(235546, "Hot Dog Tradicional", 0m, null, "salchicha_icon.png", EsPredeterminada: true, CodigoCatalogo: "29228"),
                    new(235548, "Hot Dog Doritos", 15m, null, Disponible: false, CodigoCatalogo: "29225")],
                    "Selecciona tu Hot dog individual", "flavor", OrdenGrupo: 1)
            ], CodigoCatalogo: "15746");
        var clasico = cotizador.Proyectar(catalogoClasico);
        var clasicoConDuplicadosActivos = cotizador.Proyectar(catalogoClasico with
        {
            Reglas = catalogoClasico.Reglas.Select(r => r.ReglaId < 52149
                ? r with { Opciones = r.Opciones.Select(o => o with { Disponible = true }).ToArray() } : r).ToArray()
        });
        if (!clasico.Disponible || clasico.Reglas.Select(r => r.GrupoTitulo).Distinct().Count() != 3 ||
            clasico.Reglas.Any(r => r.Opciones.Count(o => o.Disponible) < r.Min) ||
            !clasico.Reglas.Select(r => r.ReglaId).SequenceEqual(clasicoConDuplicadosActivos.Reglas.Select(r => r.ReglaId)))
            throw new Exception("El Combo Clásico de Acaya debe conservar tres componentes que se puedan completar.");
        var tamanosClasico = clasico.Reglas.Single(r => r.ReglaId == -52155).Opciones;
        var saboresClasico = clasico.Reglas.Single(r => r.ReglaId == 52155).Opciones;
        if (tamanosClasico.Length != 2 || tamanosClasico.Single(o => o.Disponible).Nombre != "Jumbo" ||
            saboresClasico.Single(o => o.EsPredeterminada).ImagenUrl != "salchicha_icon.png" ||
            saboresClasico.Any(o => o.CodigoCatalogo is "25840" or "25841"))
            throw new Exception("El hot dog del Combo Clásico debe separar tamaño y sabor y conservar la foto del tradicional.");
        Esperar(278m, clasico.Precio!.Value);
        Esperar(290m, Precio(clasico, 235516, 235517, 235525, 235543, 235545, 235546));
        Esperar(290m, Precio(clasico, 235516, 235517, 235533, 235543, 235545, 235546));
        Rechazar(clasico, 235516, 235517, 235525, 235543, 235544, 235546);

        var iceeAcaya = cotizador.Proyectar(new ProductoDto(6722, 4, "ICEE®", "combo", null, null, 20, 107m,
            [new(29986, "Tamaño", 1, 1, [new(101, "ICEE®", 0, null, EsPredeterminada: true, CodigoCatalogo: "18972")], "ICEE", "size"),
                new(29987, "Sabor", 1, 1, [new(102, "Cereza", 0, null, EsPredeterminada: true, CodigoCatalogo: "18976"),
                    new(103, "Frambuesa Azul", 0, null, CodigoCatalogo: "18979"),
                    new(104, "Mango", 0, null, Disponible: false, CodigoCatalogo: "18982")], "ICEE", "flavor")],
            CodigoCatalogo: "18972"));
        var cotizacionIcee = new OrdenCompraBuilder(cotizador, null!, validador)
            .CotizarLinea(new ProductoCompra(6722, 1, 20, [101, 103, 102]), iceeAcaya);
        Esperar(107m, cotizacionIcee.Precio);
        Esperar(50m, cotizacionIcee.Porciones[102]);
        Esperar(50m, cotizacionIcee.Porciones[103]);
        Rechazar(iceeAcaya, 101, 102, 104);

        var chicosLocales = new ProductoDto(1, 4, "Maxicombo Nachos", "combo", null, null, 23, 502m,
            [new(930, "Tamaño", 1, 1, [new(9301, "Chicos", 0m, null, CodigoCatalogo: "14162")], "Nachos 1", "size"),
             new(931, "Sabor", 1, 1, [new(9311, "Clásicos", 0m, null, EsPredeterminada: true, CodigoCatalogo: "14155"),
                 new(9312, "Doritos® Nacho", 18m, null, CodigoCatalogo: "14152")], "Nachos 1", "flavor")], CodigoCatalogo: "15766");
        var extrasLocales = new ProductoDto(2, 4, "Nachos", "combo", null, null, 23, 99m,
            [new(932, "Extras", 1, 1, [new(9321, "Extra queso", 29m, null, CodigoCatalogo: "14160"),
                new(9322, "Sin extra", 0m, null, CodigoCatalogo: "20877")], "Nachos", "extra")], CodigoCatalogo: "14175");
        var vipNachos = cotizador.Proyectar(new ProductoDto(3, 4, "Combo Nachos", "combo", null, null, 23, 327m,
            [new(933, "Tamaño", 1, 1, [new(9331, "Grandes", 15m, null, EsPredeterminada: true, CodigoCatalogo: "14175"),
                new(9332, "Chicos", 0m, null, CodigoCatalogo: "14162")], "Nachos", "size"),
             new(934, "Sabor", 1, 1, [new(9341, "Clásicos", 0m, null, EsPredeterminada: true, CodigoCatalogo: "14172"),
                new(9342, "Doritos® Nacho", 20m, null, CodigoCatalogo: "14171")], "Nachos", "flavor"),
             new(935, "Extras", 0, 1, [new(9351, "Extra queso", 29m, null, CodigoCatalogo: "14160")], "Nachos", "extra"),
             new(936, "Sabor", 1, 1, [new(9361, "Coca-Cola", 0m, null)], "Refresco", "flavor")], CodigoCatalogo: "14250"),
            new ComposicionNachosDulceria([chicosLocales, extrasLocales]));
        Esperar(376m, Precio(vipNachos, 9331, 9342, 9351, 9361));
        Esperar(359m, Precio(vipNachos, 9332, 9312, 9351, 9361));
        Esperar(330m, Precio(vipNachos, 9332, 9312, 9322, 9361));
        Rechazar(vipNachos, 9332, 9342, 9351, 9361);
        Rechazar(vipNachos, 9331, 9312, 9351, 9361);

        var aguaIndividual = cotizador.Proyectar(new ProductoDto(21, 4, "Agua Embotellada", "simple", null, null, 6, 40m,
            [new(23, "Tamaño", 1, 1, [new(31, "Agua Embotellada", 3m, null, EsPredeterminada: true, CodigoCatalogo: "275"),
                new(32, "600 ml", 0m, null)], "Agua", "size")]));
        Esperar(40m, Precio(aguaIndividual, 31));
        Esperar(37m, Precio(aguaIndividual, 32));

        var nachos = cotizador.Proyectar(new ProductoDto(22, 4, "Combo Nachos", "combo", null, null, 6, 297m,
            [
                new(24, "Tamaño", 1, 1, [new(33, "Nachos", 15m, null, EsPredeterminada: true, CodigoCatalogo: "14175"),
                    new(34, "Chicos", 0m, null)], "Nachos", "size"),
                new(25, "Extras", 1, 1, [new(35, "Extra Queso", 22m, null, EsPredeterminada: true),
                    new(36, "Sin Extra", 0m, null)], "Nachos", "extra"),
                new(26, "Sabor", 1, 1, [new(37, "Coca-Cola", 0m, null)], "Refresco", "flavor")
            ]));
        Esperar(319m, Precio(nachos, 33, 35, 37));
        Esperar(304m, Precio(nachos, 34, 35, 37));

        var magnum = cotizador.Proyectar(new ProductoDto(29, 4, "Combo Magnum®", "combo", null, null, 6, 270m,
            [
                new(40, "Tamaño", 1, 1, [new(41, "Refresco", 0m, null, Disponible: false, CodigoCatalogo: "14089")],
                    "Selecciona tu Refresco jumbo 1", "size", OrdenGrupo: 2),
                new(41, "Tamaño", 1, 1, [new(42, "Seleccion Bebidas Cb Ref Jumbo", 0m, null, EsPredeterminada: true, CodigoCatalogo: "21491"),
                    new(43, "Mediano", 0m, null, CodigoCatalogo: "14087")], "Personalizar Refresco Jumbo 1", "size", OrdenGrupo: 2),
                new(42, "Sabor", 1, 1, [new(44, "Coca-Cola®", 0m, null, EsPredeterminada: true),
                    new(45, "Cereza", 35m, null, CodigoCatalogo: "22248"), new(46, "Frambuesa Azul", 20m, null, CodigoCatalogo: "22249"),
                    new(47, "Fuze Tea", 5m, null), new(48, "Sprite", 0m, null, Disponible: false),
                    new(78, "Hielo Regular", 0m, null)],
                    "Personalizar Refresco Jumbo 1", "flavor", OrdenGrupo: 2),
                new(60, "Hielo", 1, 1, [new(79, "Poco hielo", 0m, null)],
                    "Personalizar Refresco Jumbo 1", "ingredient", OrdenGrupo: 2),
                new(43, "Tamaño", 1, 1, [new(49, "Refresco", 0m, null, Disponible: false, CodigoCatalogo: "14089")],
                    "Personalizar Refresco Jumbo 1 1", "size", OrdenGrupo: 2),
                new(44, "Sabor", 1, 1, [new(50, "Magnum®", 70m, null, CodigoCatalogo: "1783"),
                    new(51, "Almendras", 72m, null, CodigoCatalogo: "1782"), new(52, "Euphoria", 64m, null, CodigoCatalogo: "27145")],
                    "Paleta", "flavor", OrdenGrupo: 3)
            ], CodigoCatalogo: "18115"));
        var tamanoIncluido = magnum.Reglas.Single(r => r.TipoModificador == "size");
        if (!tamanoIncluido.SeleccionFija || tamanoIncluido.Opciones.Single().Nombre != "Jumbo" ||
            magnum.Reglas.Count(r => r.GrupoTitulo == "Refresco") != 3 ||
            !magnum.Reglas.Single(r => r.ReglaId == 42).Opciones.Select(o => o.OpcionId).SequenceEqual(new[] { 44, 47, 48 }))
            throw new Exception("Cada refresco debe tener un tamaño incluido y una sola selección de sabores compatibles.");
        Esperar(270m, Precio(magnum, 44, 50));
        Esperar(270m, Precio(magnum, 42, 44, 51));
        Esperar(275m, Precio(magnum, 47, 51));
        Esperar(270m, Precio(magnum, 44, 51, 79));
        Rechazar(magnum, 43, 44, 51);
        Rechazar(magnum, 45, 51);
        Rechazar(magnum, 48, 51);
        Rechazar(magnum, 44, 51, 78);

        var heladoIndividual = cotizador.Proyectar(new ProductoDto(30, 4, "Magnum®", "combo", null, null, 6, 67m,
            [new(45, "Elige el sabor", 1, 1, [new(53, "Magnum®", 67m, null, CodigoCatalogo: "1783"),
                new(54, "Almendras", 69m, null, CodigoCatalogo: "1782")], "Magnum®", "size")], CodigoCatalogo: "1783"));
        Esperar(67m, Precio(heladoIndividual, 53));
        Esperar(69m, Precio(heladoIndividual, 54));

        var personalizado = cotizador.Proyectar(new ProductoDto(31, 4, "Combo Personalizado", "combo", null, null, 6, 354m,
            [
                new(46, "Sabor", 1, 1, [new(55, "Coca-Cola", 0m, null), new(56, "Mango", 40m, null, CodigoCatalogo: "22255")],
                    "Refresco", "flavor"),
                new(47, "Tamaño", 1, 1, [new(57, "Selección personalizada", 0m, null, CodigoCatalogo: "28355")],
                    "Selección personalizada", "size"),
                new(48, "Sabor", 1, 1, [new(58, "ICEE Grande Cereza", 102m, null, CodigoCatalogo: "19235"),
                    new(59, "Hot dog chico", 77m, null, CodigoCatalogo: "14212"),
                    new(60, "Fuze Tea® Sin Azúcar", 5m, null, CodigoCatalogo: "23534")],
                    "Selección personalizada", "flavor")
            ]));
        Esperar(354m, Precio(personalizado, 55, 57, 58));
        Esperar(354m, Precio(personalizado, 55, 57, 59));
        Esperar(359m, Precio(personalizado, 55, 57, 60));
        Rechazar(personalizado, 56, 57, 59);

        var bebidasAElegir = cotizador.Proyectar(new ProductoDto(32, 4, "Arma tu combo individual", "combo",
            "1 bebida a elegir entre Agua 1 L, Refresco Jumbo o ICEE.", null, 2, 389m,
            [
                new(49, "Bebidas", 1, 1, [new(61, "Selecciona la bebida jumbo", 0m, null, CodigoCatalogo: "26169")], "Selecciona tu bebida", "size"),
                new(50, "Sabor", 1, 1, [new(62, "Coca-Cola", 0m, null), new(63, "ICEE Cereza", 0m, null, CodigoCatalogo: "22248"),
                    new(80, "1 LT", 45m, null, CodigoCatalogo: "18791")],
                    "Selecciona tu bebida", "flavor")
            ]));
        Esperar(389m, Precio(bebidasAElegir, 61, 63));
        Esperar(389m, Precio(bebidasAElegir, 61, 80));

        var bebidasVip = cotizador.Proyectar(new ProductoDto(33, 4, "Combo Burger Para Compartir", "combo", null, null, 2, 480m,
            [
                new(51, "Tamaño", 1, 1, [new(64, "Refresco", 0m, null, CodigoCatalogo: "26442")],
                    "Selecciona el sabor de tu refresco", "size"),
                new(52, "Elige el sabor", 1, 1, [new(65, "Coca-Cola", 0m, null),
                    new(66, "Corona Extra®", 89m, null, CodigoCatalogo: "924"), new(67, "Cereza", 55m, null, CodigoCatalogo: "22248"),
                    new(81, "Cerveza Michelob Ultra", 97m, null, CodigoCatalogo: "17169"),
                    new(82, "Topo Chico Cantarito", 87m, null, CodigoCatalogo: "26983"),
                    new(83, "Jack&Coke®", 92m, null, CodigoCatalogo: "24975")], "Selecciona el sabor de tu refresco", "flavor")
            ]));
        if (bebidasVip.Reglas.Any(r => r.GrupoTitulo != "Bebida"))
            throw new Exception("Los combos que permiten cerveza deben mostrar un grupo de bebida.");
        Esperar(569m, Precio(bebidasVip, 66));
        Esperar(480m, Precio(bebidasVip, 81));
        Esperar(480m, Precio(bebidasVip, 82));
        Esperar(480m, Precio(bebidasVip, 83));
        Rechazar(bebidasVip, 67);

        var hieloConTopping = cotizador.Proyectar(new ProductoDto(34, 4, "Combo ICEE® con Skwinkles®", "combo", null, null, 3, 375m,
            [
                new(53, "Tamaño", 1, 1, [new(68, "ICEE®", 0m, null, CodigoCatalogo: "18972")], "ICEE® 1", "size"),
                new(54, "Elige primera mitad", 1, 1, [new(69, "Cereza", 0m, null, CodigoCatalogo: "18976")], "ICEE® 1", "flavor"),
                new(55, "Elige segunda mitad", 1, 1, [new(70, "Frambuesa Azul", 0m, null, CodigoCatalogo: "18979")], "ICEE® 1", "flavor"),
                new(56, "Elige tu topping", 0, 2, [new(71, "Topping Pelon pelo rico", 15m, null, CodigoCatalogo: "25810"),
                    new(72, "Topping ICEE sirena", 10m, null, Disponible: false, CodigoCatalogo: "25216")], "ICEE® 1", "extra"),
                new(57, "Sabor", 1, 1, [new(73, "Salsagheti", 0m, null)], "Skwinkles®", "flavor")
            ], CodigoCatalogo: "17504"));
        Esperar(375m, Precio(hieloConTopping, 68, 69, 70, 73));
        Esperar(390m, Precio(hieloConTopping, 68, 69, 70, 71, 73));
        Rechazar(hieloConTopping, 68, 69, 70, 72, 73);

        var cornetto = cotizador.Proyectar(new ProductoDto(35, 4, "Combo Cornetto®", "combo", null, null, 3, 270m,
            [
                new(58, "Sabor", 1, 1, [new(74, "Coca-Cola", 0m, null)], "Refresco", "flavor"),
                new(59, "Elige el sabor", 1, 1, [new(75, "Chocollage®", 47m, null, CodigoCatalogo: "1778"),
                    new(76, "Oreo®", 55m, null, CodigoCatalogo: "7272"),
                    new(77, "M&Ms®", 55m, null, CodigoCatalogo: "23121")], "Cornetto®", "flavor")
            ], CodigoCatalogo: "14394"));
        Esperar(270m, Precio(cornetto, 74, 75));
        Esperar(270m, Precio(cornetto, 74, 76));
        Esperar(270m, Precio(cornetto, 74, 77));

        var snickers = cotizador.Proyectar(new ProductoDto(36, 4, "Combo Snickers® con Hot Dog", "combo", null, null, 3, 332m,
            [
                new(61, "Sabor", 1, 1, [new(84, "Coca-Cola", 0m, null)], "Refresco", "flavor"),
                new(62, "Tamaño", 1, 1, [new(85, "Hot Dog Individual", 0m, null, CodigoCatalogo: "29223")], "Hot dog individual", "size"),
                new(63, "Sabor", 1, 1, [new(86, "Hot Dog Chico", 0m, null, EsPredeterminada: true, CodigoCatalogo: "25840"),
                    new(87, "Hot Dog Jumbo", 12m, null, CodigoCatalogo: "25841"),
                    new(88, "Hot Dog Tradicional", 0m, null, "salchicha_icon.png", EsPredeterminada: true, CodigoCatalogo: "29228"),
                    new(89, "Hot Dog Doritos", 15m, null, CodigoCatalogo: "29225")], "Hot dog individual", "flavor")
            ], CodigoCatalogo: "16896"));
        if (!snickers.Reglas.Single(r => r.TipoModificador == "size").Opciones.Select(o => o.Nombre).SequenceEqual(new[] { "Chico", "Jumbo" }) ||
            snickers.Reglas.Single(r => r.ReglaId == 63).Opciones.First(o => o.EsPredeterminada).ImagenUrl != "salchicha_icon.png")
            throw new Exception("La selección del hot dog debe conservar su sabor predeterminado y separar los tamaños.");
        Esperar(332m, Precio(snickers, 84, 85, 86, 88));
        Esperar(332m, Precio(snickers, 84, 85, 87, 89));
        Rechazar(snickers, 84, 85, 87);
        Rechazar(snickers, 84, 85, 86, 87, 88);

        var micha = cotizador.Proyectar(new ProductoDto(37, 4, "Combo Micha", "combo", null, null, 3, 395m,
            [
                new(64, "Sabor", 1, 1, [new(90, "Coca-Cola", 0m, null)], "Refresco", "flavor"),
                new(65, "Sabor", 1, 1, [new(91, "Helado Micha", 92m, null, CodigoCatalogo: "21213"),
                    new(92, "Micha Oreo", 92m, null, CodigoCatalogo: "8138"), new(93, "Mordisko", 92m, null, CodigoCatalogo: "9692"),
                    new(94, "Napolitano", 46m, null, CodigoCatalogo: "16852")], "Helado", "flavor")
            ], CodigoCatalogo: "16454"));
        Esperar(395m, Precio(micha, 90, 91));
        Esperar(395m, Precio(micha, 90, 92));
        Esperar(395m, Precio(micha, 90, 93));
        Console.WriteLine("PASS dulcería en memoria: precios, bebidas incluidas, sabores válidos, hielo opcional y agotados.");

        decimal Precio(ProductoDto producto, params int[] ids) =>
            cotizador.Calcular(producto, validador.Validar(producto, ids));

        static void Esperar(decimal esperado, decimal actual)
        {
            if (esperado != actual) throw new Exception($"Se esperaba {esperado} en dulcería y se obtuvo {actual}.");
        }

        void Rechazar(ProductoDto producto, params int[] ids)
        {
            try { Precio(producto, ids); }
            catch (ConflictoCompra) { return; }
            throw new Exception($"Se aceptó una selección inválida: {string.Join(",", ids)}.");
        }
    }
}
