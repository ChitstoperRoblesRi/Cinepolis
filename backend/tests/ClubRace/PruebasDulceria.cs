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
        Console.WriteLine("PASS dulcería en memoria: tamaños, descuento regional, límites de sabores, máximo extra e hielos opcionales.");
    }
}
