using System.Globalization;

namespace Cinepolis.Application;

/// <summary>Condiciones publicadas para orientar al socio. No representa autorización de canje.</summary>
public sealed record BeneficioClub(string Codigo, string Nombre, string Condiciones)
{
    public bool RequiereCuentaClub => true;
}

public static class BeneficiosClub
{
    public static IReadOnlyList<BeneficioClub> Consultar(PerfilClub socio, DateOnly hoy)
    {
        var cultura = CultureInfo.GetCultureInfo("es-MX");
        var porcentaje = socio.PorcentajeAcumulacionPuntos.ToString("0.##", cultura);
        List<BeneficioClub> beneficios = [
            new("bienvenida", "Bienvenida 2×1",
                "Alta desde la web o app. El beneficio se carga dentro de las 24 horas siguientes al registro. Un uso para dos entradas en la misma función tradicional 2D, sujeto a activación, vigencia y cupo."),
            new("martes", "Martes 2×1",
                "Compra y función el mismo martes, con ambas entradas en la misma función, horario y formato. Hasta cinco transacciones al día, sobre la tarifa de adulto más alta de la semana. Excluye preventas y funciones especiales. No acumulable."),
            new("lunes", "Combo Lunes",
                "Dos entradas para la misma función, dos refrescos Jumbo y palomitas Jumbo mantequilla. Compra y función el mismo lunes y en el mismo cine participante. Sin VIP ni pago con puntos. Un combo por socio al día."),
            new("puntos", "Puntos Club Cinépolis",
                $"Tu nivel acumula el {porcentaje}% en compras participantes. Cada punto equivale a $1 MXN al canjearlo. Consulta el saldo y su vigencia en tu cuenta."),
            new("preventas", "Acceso anticipado a preventas especiales",
                "Aplica a boletos, dulcería y otros productos anunciados para cada preventa. Sujeto a disponibilidad, vigencia y canales participantes.")
        ];
        if (socio.MesNacimiento == hoy.Month)
            beneficios.Add(new("cumpleanos", "Beneficios de cumpleaños",
                "Durante el mes de cumpleaños, un uso por día de cada beneficio participante. Incluye 2×1 en entradas de formatos participantes, 2×1 en refrescos grandes y palomitas Jumbo mantequilla en dulcería tradicional, y precios especiales en Spyral y Coffee Tree participantes."));

        const CompareOptions ignorarMayusculasYAcentos = CompareOptions.IgnoreCase | CompareOptions.IgnoreNonSpace;
        var nivel = socio.NombreNivel.Trim();
        var comparador = cultura.CompareInfo;
        var fan = comparador.Compare(nivel, "Fan", ignorarMayusculasYAcentos) == 0;
        var fanatico = comparador.Compare(nivel, "Fanático", ignorarMayusculasYAcentos) == 0;
        var superior = comparador.Compare(nivel, "Súper Fanático", ignorarMayusculasYAcentos) == 0;
        var fin2026 = new DateOnly(2026, 12, 31);

        if (hoy >= new DateOnly(2026, 7, 21) && hoy <= fin2026 && (fan || fanatico || superior))
        {
            int precio = superior ? 425 : fan ? 475 : 450;
            beneficios.Add(new("bagui_pareja", "Combo Bagui en Pareja",
                $"Precio para tu nivel de ${precio} MXN. Incluye dos baguis a elegir, palomitas grandes mantequilla y dos refrescos Jumbo. Una redención diaria en el punto de venta VIP participante, sin combinar descuentos."));
        }
        if (fanatico || superior)
        {
            beneficios.Add(new("refill", "Refill en dulcería",
                "Presenta cuenta, ticket y envase original en la dulcería del cine de compra ese mismo día. Aplica a refill de refresco grande o de palomitas mantequilla grandes o Jumbo, sujeto a disponibilidad."));
            beneficios.Add(new("boletos_semestre", "Boletos a precio especial",
                $"Hasta {(superior ? 12 : 6)} por semestre para 3D, Macro XE, Pluus, IMAX, 4DX o Sala Junior en cines tradicionales, o 2D en VIP. Los boletos caducan al cierre del semestre."));
        }
        if (superior)
        {
            beneficios.Add(new("boletos_puntos", "Precio especial con puntos", "El total de la compra debe cubrirse con puntos. Depende del cine, formato y sala."));
            if (hoy >= new DateOnly(2026, 1, 18) && hoy <= fin2026)
                beneficios.Add(new("vip_mensual", "Entradas VIP a precio especial",
                    "Hasta cuatro entradas al mes en total, entre VIP 2D a $115 MXN y VIP 3D a $130 MXN. Sujeto a cupo y funciones participantes. Vigente hasta el 31 de diciembre de 2026."));
            if (hoy >= new DateOnly(2026, 7, 25) && hoy <= fin2026)
                beneficios.Add(new("boneless_wings", "Combo Boneless Wings",
                    "Incluye una orden de boneless y dos cervezas participantes. Una redención diaria en cine VIP participante. El precio depende del cine y está sujeto a disponibilidad."));
            if (hoy >= new DateOnly(2026, 10, 1) && hoy <= fin2026)
                beneficios.Add(new("sushi_mix", "Combo Sushi Mix", "En punto de venta participante, sujeto a disponibilidad. Una redención diaria."));
        }
        return beneficios;
    }
}
