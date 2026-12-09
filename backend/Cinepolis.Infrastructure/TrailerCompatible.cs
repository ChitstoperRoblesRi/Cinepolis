using System.ComponentModel;
using System.Diagnostics;
using Cinepolis.Application;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging;

namespace Cinepolis.Infrastructure;

/// <summary>Prepara video H.264/AAC para los navegadores que no reproducen la fuente del catálogo.</summary>
public sealed class TrailerCompatible(HttpClient http, string ffmpeg, ILogger<TrailerCompatible> log) : ITrailerCompatible, IDisposable
{
    private const int MiB = 1024 * 1024;
    private const int MaxOrigen = 64 * MiB;
    private const int MaxSalida = 32 * MiB;
    private readonly MemoryCache cache = new(new MemoryCacheOptions { SizeLimit = 96 * MiB });
    private readonly SemaphoreSlim conversion = new(1);

    public async Task<byte[]?> ObtenerAsync(string origen, CancellationToken token)
    {
        if (!Uri.TryCreate(origen, UriKind.Absolute, out var url) || url.Scheme != Uri.UriSchemeHttps ||
            url.Host != "pimcore-content.cinepolis.com" || !url.IsDefaultPort || url.UserInfo.Length != 0 ||
            !url.AbsolutePath.StartsWith("/assets/Mexico/Tickets/Movies/", StringComparison.Ordinal) ||
            !url.AbsolutePath.EndsWith(".mp4", StringComparison.OrdinalIgnoreCase)) return null;

        if (cache.TryGetValue<byte[]>(url, out var disponible)) return disponible;

        using var plazo = CancellationTokenSource.CreateLinkedTokenSource(token);
        plazo.CancelAfter(TimeSpan.FromSeconds(55));
        var adquirido = false;
        try
        {
            // Las peticiones cercanas del mismo tráiler reutilizan el resultado de la primera conversión.
            await conversion.WaitAsync(plazo.Token);
            adquirido = true;
            if (cache.TryGetValue<byte[]>(url, out disponible)) return disponible;

            var video = await ConvertirAsync(url, plazo.Token);
            cache.Set(url, video, new MemoryCacheEntryOptions().SetSize(video.Length).SetSlidingExpiration(TimeSpan.FromMinutes(30)));
            return video;
        }
        catch (Exception error) when (!token.IsCancellationRequested &&
            error is HttpRequestException or IOException or Win32Exception or OperationCanceledException)
        {
            log.LogWarning(error, "No se pudo generar el tráiler compatible desde {Ruta}", url.AbsolutePath);
            throw new TrailerCompatibleNoDisponible(error);
        }
        finally
        {
            if (adquirido) conversion.Release();
        }
    }

    private async Task<byte[]> ConvertirAsync(Uri url, CancellationToken token)
    {
        var carpeta = Directory.CreateTempSubdirectory("cinepolis-trailer-");
        var entrada = Path.Combine(carpeta.FullName, "origen.mp4");
        var salida = Path.Combine(carpeta.FullName, "compatible.mp4");
        try
        {
            using (var respuesta = await http.GetAsync(url, HttpCompletionOption.ResponseHeadersRead, token))
            {
                respuesta.EnsureSuccessStatusCode();
                if (!string.Equals(respuesta.Content.Headers.ContentType?.MediaType, "video/mp4", StringComparison.OrdinalIgnoreCase) ||
                    respuesta.Content.Headers.ContentLength is not (> 0 and <= MaxOrigen))
                    throw new IOException("El origen no es un MP4 de tamaño admitido.");

                await using var flujo = await respuesta.Content.ReadAsStreamAsync(token);
                await using var archivo = File.Create(entrada);
                await flujo.CopyToAsync(archivo, token);
            }

            var inicio = new ProcessStartInfo(ffmpeg) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardError = true };
            string[] argumentos = ["-nostdin", "-v", "error", "-protocol_whitelist", "file", "-f", "mov", "-threads", "2", "-i", entrada,
                "-map", "0:v:0", "-map", "0:a:0?", "-vf", "scale=1280:720:force_original_aspect_ratio=decrease:force_divisible_by=2",
                "-c:v", "libx264", "-threads", "2", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-crf", "24",
                "-maxrate", "2500k", "-bufsize", "5M", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", salida];
            foreach (var argumento in argumentos) inicio.ArgumentList.Add(argumento);

            using var proceso = Process.Start(inicio) ?? throw new IOException("No se pudo iniciar FFmpeg.");
            var diagnostico = proceso.StandardError.ReadToEndAsync();
            try { await proceso.WaitForExitAsync(token); }
            catch (OperationCanceledException)
            {
                if (!proceso.HasExited) proceso.Kill(entireProcessTree: true);
                await proceso.WaitForExitAsync();
                throw;
            }
            var detalle = await diagnostico;
            if (proceso.ExitCode != 0) throw new IOException($"Falló la conversión de FFmpeg ({proceso.ExitCode}): {detalle}");
            if (new FileInfo(salida).Length is not (> 0 and <= MaxSalida)) throw new IOException("El MP4 compatible excede el tamaño admitido.");
            return await File.ReadAllBytesAsync(salida, token);
        }
        finally
        {
            File.Delete(entrada);
            File.Delete(salida);
            carpeta.Delete();
        }
    }

    public void Dispose()
    {
        cache.Dispose();
        conversion.Dispose();
        http.Dispose();
    }
}
