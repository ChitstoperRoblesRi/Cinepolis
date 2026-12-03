namespace Cinepolis.Application;

/// <summary>Condiciones publicadas para orientar al socio. No representa autorización de canje.</summary>
public sealed record BeneficioClub(string Codigo, string Nombre, string Condiciones);

public static class BeneficiosClub
{
    public static IReadOnlyList<BeneficioClub> Consultar(PerfilClub socio, DateOnly hoy)
    {
        List<BeneficioClub> beneficios = [
            new("bienvenida", "Bienvenida 2×1", "Alta digital. Un uso en tradicional 2D, sujeto a activación y vigencia."),
            new("martes", "Martes 2×1", "Compra y función el mismo martes. Misma función y horario. Hasta cinco transacciones al día. Excluye preventas y funciones especiales."),
            new("lunes", "Combo Lunes", "Dos entradas para la misma función, dos refrescos Jumbo y palomitas Jumbo mantequilla. Solo el lunes de compra y en el mismo cine. Sin VIP ni pago con puntos. Un combo por socio al día.")
        ];
        if (socio.MesNacimiento == hoy.Month)
            beneficios.Add(new("cumpleanos", "Beneficios de cumpleaños",
                "Durante el mes de cumpleaños. El canal y los productos participantes dependen del beneficio."));
        var nivel = socio.NombreNivel;
        var superior = nivel is "Super Fanatico" or "Súper Fanático";
        if (hoy >= new DateOnly(2026, 7, 21) && hoy <= new DateOnly(2026, 12, 31)
            && (superior || nivel is "Fan" or "Fanatico" or "Fanático"))
        {
            int precio = superior ? 425 : nivel == "Fan" ? 475 : 450;
            beneficios.Add(new("bagui_pareja", "Combo Bagui en Pareja",
                $"Precio para tu nivel: {precio} MXN en VIP participante. Una redención diaria en punto de venta, sin combinar descuentos."));
        }
        if (superior || nivel is "Fanatico" or "Fanático")
        {
            beneficios.Add(new("refill", "Refill en dulcería", "Presenta cuenta y ticket el mismo día en el cine de compra. Refresco grande o palomitas mantequilla grandes o Jumbo, con el envase original."));
            beneficios.Add(new("boletos_semestre", "Boletos a precio especial",
                $"Hasta {(superior ? 12 : 6)} por semestre en formatos participantes. El saldo no se transfiere al siguiente semestre."));
        }
        if (superior)
        {
            beneficios.Add(new("boletos_puntos", "Precio especial con puntos", "El total de la compra debe cubrirse con puntos. Depende del cine, formato y sala."));
            if (hoy >= new DateOnly(2026, 10, 1) && hoy <= new DateOnly(2026, 12, 31))
                beneficios.Add(new("sushi_mix", "Combo Sushi Mix", "En punto de venta participante, sujeto a disponibilidad. Una redención diaria."));
        }
        return beneficios;
    }
}
