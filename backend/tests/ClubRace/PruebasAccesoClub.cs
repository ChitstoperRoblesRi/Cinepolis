using System.Net;
using System.Net.Sockets;
using System.Text;
using Cinepolis.Application;
using Cinepolis.Infrastructure;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

internal static class PruebasAccesoClub
{
    public static async Task EjecutarAsync(bool conSmtpLocal)
    {
        const string correo = "socio.prueba@example.invalid";
        const string correoRechazado = "reintento@example.invalid";
        using var limite = new CancellationTokenSource(TimeSpan.FromSeconds(15));
        var token = limite.Token;
        var repositorio = new RegistroEnMemoria();
        var accesoSinSmtp = new AccesoClub(repositorio, CrearCorreoOtp(new()));
        await EsperarFalloAsync(() => accesoSinSmtp.SolicitarCodigoAsync(new(correo), token));
        Verificar(repositorio.Solicitudes == 0, "La configuración incompleta generó un código.");

        var transporte = new CorreoEnMemoria();
        var acceso = new AccesoClub(repositorio, transporte);
        Verificar(await acceso.SolicitarCodigoAsync(new($"  {correo}  "), token), "No se emitió el primer OTP.");
        var primerMensaje = transporte.Envios.Single();
        var codigo = primerMensaje.Codigo;
        Verificar(primerMensaje.Destino == correo && codigo.Length == 6 && codigo.All(char.IsAsciiDigit),
            "El mensaje debe dirigirse al correo solicitado y contener un código de seis dígitos.");
        Verificar(repositorio.Pendientes.Values.Single() == (correo.ToLowerInvariant(), codigo),
            "El código recibido no corresponde al código que guardó el flujo.");
        Verificar(!await acceso.SolicitarCodigoAsync(new(correo.ToUpperInvariant()), token) && transporte.Envios.Count == 1,
            "Una solicitud limitada por la espera de reenvío llegó al transporte de correo.");

        transporte.Rechazar = true;
        await EsperarFalloAsync(() => acceso.SolicitarCodigoAsync(new(correoRechazado), token));
        Verificar(transporte.Envios.Last().Destino == correoRechazado, "El transporte rechazó un destino diferente.");
        Verificar(repositorio.Anulados.SequenceEqual([2]) && repositorio.Pendientes.Keys.SequenceEqual([1]),
            "El fallo de entrega debe anular únicamente el código de ese intento.");

        transporte.Rechazar = false;
        Verificar(await acceso.SolicitarCodigoAsync(new(correoRechazado), token), "El fallo de entrega bloqueó el reintento.");
        var reenvio = transporte.Envios.Last();
        Verificar(reenvio.Destino == correoRechazado &&
            repositorio.Pendientes[3] == (correoRechazado.ToLowerInvariant(), reenvio.Codigo),
            "El reintento no entregó el código nuevo al mismo correo.");

        var login = new Login(correo, codigo);
        Verificar(await acceso.VerificarAsync(login, token) == new CodigoVerificado(true, false),
            "El primer código no permite continuar al alta.");
        var nacimiento = new DateOnly(2000, 12, 8);
        var registro = new Registro(correo, codigo, "socio-prueba", "Socio", "Prueba", nacimiento,
            "Prefiero no responder", "12345", "5512345678");
        var socio = await acceso.AutenticarAsync(login, registro, token);
        Verificar(socio is > 0 && repositorio.Cuentas.Single().Value.Datos == registro,
            "El alta no conservó los datos del registro.");
        Verificar(await acceso.AutenticarAsync(login, registro, token) is null, "El código de alta se reutilizó.");

        Verificar(await acceso.SolicitarCodigoAsync(new(correo), token), "No se emitió el código de acceso.");
        login = new(correo, transporte.Envios.Last().Codigo);
        Verificar(await acceso.VerificarAsync(login, token) == new CodigoVerificado(true, true) &&
            await acceso.AutenticarAsync(login, null, token) == socio,
            "El código de acceso no identificó al socio registrado.");
        Verificar(await acceso.AutenticarAsync(login, null, token) is null, "El código de acceso se reutilizó.");

        var hoy = new DateOnly(2026, 12, 8);
        Verificar(AccesoClub.CumpleEdadMinima(new(2008, 12, 8), hoy) &&
            !AccesoClub.CumpleEdadMinima(new(2008, 12, 9), hoy) &&
            !AccesoClub.CumpleEdadMinima(hoy.AddDays(1), hoy),
            "La edad mínima no respeta el día del cumpleaños.");
        Console.WriteLine("PASS flujo Club con adaptadores en memoria: configuración, OTP, reenvío, alta, acceso y edad mínima.");
        if (conSmtpLocal)
            await VerificarSmtpLocalAsync(correo, token);
    }

    private static async Task VerificarSmtpLocalAsync(string correo, CancellationToken token)
    {
        using var smtp = new TcpListener(IPAddress.Loopback, 0);
        smtp.Start();
        var transporte = CrearCorreoOtp(new()
        {
            Host = IPAddress.Loopback.ToString(),
            Puerto = ((IPEndPoint)smtp.LocalEndpoint).Port,
            Tls = false,
            De = "club@example.invalid"
        });

        var envio = AtenderSmtpAsync(smtp, rechazar: false, token);
        await transporte.EnviarAsync(correo, "001234", token);
        var entrega = await envio;
        var partes = entrega.Datos.Split("\n\n", 2);
        Verificar(partes.Length == 2 && partes[0].Contains("Content-Transfer-Encoding: base64", StringComparison.OrdinalIgnoreCase),
            "El mensaje SMTP no tiene el cuerpo MIME esperado.");
        var cuerpo = Encoding.UTF8.GetString(Convert.FromBase64String(partes[1]));
        Verificar(entrega.Destino == correo && cuerpo.Contains("Tu código es 001234. Vence en cinco minutos."),
            "El correo SMTP debe conservar destinatario, código y vigencia.");

        envio = AtenderSmtpAsync(smtp, rechazar: true, token);
        await EsperarFalloAsync(() => transporte.EnviarAsync(correo, "123456", token));
        Verificar((await envio).Destino == correo, "El servidor SMTP local recibió un destinatario diferente.");
        Console.WriteLine("PASS transporte SMTP local: destinatario, código con ceros, vigencia y manejo del rechazo.");
    }

    private static CorreoOtp CrearCorreoOtp(ConfiguracionCorreoClub configuracion) =>
        new(Options.Create(configuracion), NullLogger<CorreoOtp>.Instance);

    private static void Verificar(bool condicion, string mensaje)
    {
        if (!condicion)
            throw new InvalidOperationException(mensaje);
    }

    private static async Task EsperarFalloAsync(Func<Task> operacion)
    {
        try { await operacion(); }
        catch (CorreoOtpNoDisponible) { return; }
        throw new InvalidOperationException("El envío debió reportar que SMTP no estaba disponible.");
    }

    private sealed record EntregaSmtp(string Destino, string Datos);

    private static async Task<EntregaSmtp> AtenderSmtpAsync(TcpListener listener, bool rechazar, CancellationToken token)
    {
        using var cliente = await listener.AcceptTcpClientAsync(token);
        using var conexion = cliente.GetStream();
        using var entrada = new StreamReader(conexion);
        await using var salida = new StreamWriter(conexion) { AutoFlush = true, NewLine = "\r\n" };
        string destino = "";
        List<string> datos = [];

        await salida.WriteLineAsync("220 localhost SMTP de prueba");
        while (await entrada.ReadLineAsync(token) is { } comando)
        {
            if (comando.StartsWith("EHLO ") || comando.StartsWith("HELO ") || comando.StartsWith("MAIL FROM:"))
                await salida.WriteLineAsync("250 OK");
            else if (comando.StartsWith("RCPT TO:"))
            {
                destino = comando["RCPT TO:".Length..].Trim().Trim('<', '>');
                await salida.WriteLineAsync(rechazar ? "550 Destino rechazado" : "250 OK");
                if (rechazar)
                    return new(destino, "");
            }
            else if (comando == "DATA")
            {
                await salida.WriteLineAsync("354 Esperando el mensaje");
                while (await entrada.ReadLineAsync(token) is { } linea && linea != ".")
                    datos.Add(linea);
                await salida.WriteLineAsync("250 Recibido");
            }
            else if (comando == "QUIT")
            {
                await salida.WriteLineAsync("221 Closing connection");
                break;
            }
            else
                throw new InvalidOperationException("El cliente SMTP envió un comando inesperado.");
        }

        return new(destino, string.Join('\n', datos));
    }

    private sealed class CorreoEnMemoria : ICorreoOtp
    {
        internal bool Rechazar { get; set; }
        internal List<(string Destino, string Codigo)> Envios { get; } = [];

        public void ComprobarConfiguracion() { }

        public Task EnviarAsync(string correo, string codigo, CancellationToken token)
        {
            Envios.Add((correo, codigo));
            return Rechazar
                ? Task.FromException(new CorreoOtpNoDisponible("Rechazo de correo simulado."))
                : Task.CompletedTask;
        }
    }

    private sealed class RegistroEnMemoria : IAccesoClubRepository
    {
        private int ultimoId;
        internal int Solicitudes { get; private set; }
        internal Dictionary<int, (string Correo, string Codigo)> Pendientes { get; } = [];
        internal List<int> Anulados { get; } = [];
        internal Dictionary<string, (int Id, Registro Datos)> Cuentas { get; } = [];

        public Task<int?> CrearCodigoAsync(string correo, string codigo, CancellationToken token)
        {
            Solicitudes++;
            if (Pendientes.Values.Any(otp => otp.Correo == correo))
                return Task.FromResult<int?>(null);
            Pendientes.Add(++ultimoId, (correo, codigo));
            return Task.FromResult<int?>(ultimoId);
        }

        public Task AnularCodigoAsync(int otpId, CancellationToken token)
        {
            Anulados.Add(otpId);
            Pendientes.Remove(otpId);
            return Task.CompletedTask;
        }

        public Task<CodigoVerificado> VerificarCodigoAsync(Login login, CancellationToken token)
        {
            var correo = login.Correo.ToLowerInvariant();
            var valido = Pendientes.ContainsValue((correo, login.Codigo));
            return Task.FromResult(new CodigoVerificado(valido, valido && Cuentas.ContainsKey(correo)));
        }

        public Task<int?> AutenticarAsync(Login login, Registro? registro, CancellationToken token)
        {
            var correo = login.Correo.ToLowerInvariant();
            var otp = Pendientes.SingleOrDefault(par => par.Value == (correo, login.Codigo));
            if (otp.Key == 0)
                return Task.FromResult<int?>(null);

            if (registro is not null)
                Cuentas.Add(correo, (Cuentas.Count + 1, registro));
            if (!Cuentas.TryGetValue(correo, out var socio))
                return Task.FromResult<int?>(null);

            Pendientes.Remove(otp.Key);
            return Task.FromResult<int?>(socio.Id);
        }
    }
}
