using Cinepolis.Application;

internal static class PruebasPromocionesClub
{
    public static async Task EjecutarAsync()
    {
        var contenido = new ConsultarContenido(new Catalogo(), new CanjeClub(3, []));
        var promociones = await contenido.PromocionesAsync([], CancellationToken.None);
        if (!promociones.Select(p => p.RequiereCuentaClub).SequenceEqual(new bool?[] { true, true, true, null }))
            throw new Exception("Se deben identificar los requisitos explícitos de Club y conservar el resto sin clasificación.");
        Console.WriteLine("Promociones Club: requisito de cuenta por nivel, tipo e ID configurado verificado.");
    }

    private sealed class Catalogo : IContenidoRepository
    {
        public Task<IReadOnlyList<PromocionDto>> PromocionesAsync(IReadOnlyList<int> complejos, CancellationToken token) =>
            Task.FromResult<IReadOnlyList<PromocionDto>>([
                Promocion(1, "combo", "Fan"),
                Promocion(2, "beneficio_nivel"),
                Promocion(3, "2x1"),
                Promocion(4, "descuento")
            ]);

        public Task<IReadOnlyList<BannerDto>> BannersAsync(IReadOnlyList<int> complejos, CancellationToken token) =>
            throw new NotSupportedException();

        public Task<IReadOnlyList<ProximoEstrenoDto>> ProximosEstrenosAsync(CancellationToken token) =>
            throw new NotSupportedException();

        private static PromocionDto Promocion(int id, string tipo, string? nivel = null) =>
            new(id, $"Promoción {id}", tipo, null, null, new DateOnly(2026, 12, 1), null, nivel, true);
    }
}
