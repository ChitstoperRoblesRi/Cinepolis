using Cinepolis.Domain;

namespace Cinepolis.Application;

public interface ITrailerCompatible
{
    Task<byte[]?> ObtenerAsync(string origen, CancellationToken token);
}

public sealed class TrailerCompatibleNoDisponible : Exception
{
    public TrailerCompatibleNoDisponible(Exception? causa = null)
        : base("La versión compatible del tráiler no está disponible por el momento.", causa) { }
}

public sealed class ConsultarTrailer(IPeliculaQueryRepository peliculas, ITrailerCompatible adaptador)
{
    public async Task<byte[]?> ObtenerAsync(int peliculaId, CancellationToken token)
    {
        var pelicula = await peliculas.FichaAsync(peliculaId, token);
        return pelicula?.TrailerUrl is { } origen ? await adaptador.ObtenerAsync(origen, token) : null;
    }
}
