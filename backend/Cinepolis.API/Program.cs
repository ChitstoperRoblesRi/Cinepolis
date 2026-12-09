using Cinepolis.Domain;
using Cinepolis.API;
using Cinepolis.Application;
using Cinepolis.Infrastructure;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Diagnostics;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<ErroresAplicacionHandler>();
builder.Services.AddSingleton<TokensClub>();
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer();
builder.Services.AddOptions<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme)
    .Configure<TokensClub>((options, tokens) => tokens.Configurar(options));
builder.Services.AddAuthorization();
builder.Services.AddDataProtection();
builder.Services.AddSingleton<CredencialReserva>();
builder.Services.AddSingleton<CredencialTarjeta>();
builder.Services.AddOptions<ConfiguracionCorreoClub>().BindConfiguration("Smtp");
builder.Services.AddSingleton<ICorreoOtp, CorreoOtp>();
builder.Services.AddScoped<IAccesoClubRepository, ClubRepository>();
builder.Services.AddScoped<IClubQueryRepository, ClubRepository>();
builder.Services.AddSingleton<IReadOnlyList<VarianteRefill>>(builder.Configuration.GetSection("Club:Refills").Get<VarianteRefill[]>() ?? []);
builder.Services.AddScoped<IRefillClub, RefillClub>();
builder.Services.AddScoped<AccesoClub>();
builder.Services.AddScoped<ConsultarClub>();
builder.Services.AddScoped<IOrdenRepository, OrdenRepository>();
builder.Services.AddScoped<IUnitOfWork, DapperUnitOfWork>();
builder.Services.AddSingleton<IPrecioDulceriaStrategy, EstrategiaPrecioProductoBase>();
builder.Services.AddSingleton<IPrecioDulceriaStrategy, EstrategiaPrecioCombo>();
builder.Services.AddSingleton<CalculadoraPrecioDulceriaContext>();
builder.Services.AddSingleton<ICotizadorDulceria>(sp => sp.GetRequiredService<CalculadoraPrecioDulceriaContext>());
builder.Services.AddSingleton<IValidadorSeleccionDulceria, ValidadorSeleccionDulceria>();
builder.Services.AddSingleton<IGeneradorQr, GeneradorQr>();
builder.Services.AddSingleton<ILectorQr, GeneradorQr>();
builder.Services.AddScoped<ICanjeComprobante, CanjeComprobante>();
builder.Services.AddScoped<INotificadorVenta, NotificadorVenta>();
builder.Services.AddScoped<ServicioOrdenes>();
builder.Services.AddSingleton(new CanjeClub(builder.Configuration.GetValue<int>("Club:Martes:PromocionId"),
    builder.Configuration.GetSection("Club:Martes:Ofertas").Get<OfertaMartes[]>() ?? [],
    builder.Configuration.GetValue<int>("Club:Lunes:PromocionId"),
    builder.Configuration.GetSection("Club:Lunes:Ofertas").Get<OfertaLunes[]>() ?? [],
    builder.Configuration.GetSection("Club:OfertasBoleto").Get<OfertaBoletoClub[]>() ?? [],
    builder.Configuration.GetSection("Club:PromocionesConVisita").Get<int[]>() ?? []));
builder.Services.AddSingleton(new PoliticaPago(builder.Environment.IsDevelopment() ||
    builder.Configuration.GetValue<bool>("Pagos:PermitirSimulacion")));
builder.Services.AddScoped<OrdenCompraBuilder>();
builder.Services.AddControllers();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();
builder.Services.AddSignalR();
var origins = builder.Configuration.GetSection("Cors:Origins").Get<string[]>() ?? [];
builder.Services.AddCors(options => options.AddDefaultPolicy(policy =>
    policy.WithOrigins(origins).AllowAnyHeader().AllowAnyMethod().AllowCredentials()));
builder.Services.AddSingleton<IDbConnectionFactory>(_ => new NpgsqlConnectionFactory(
    builder.Configuration.GetConnectionString("CinepolisDb") ?? throw new InvalidOperationException("Falta ConnectionStrings:CinepolisDb.")));
builder.Services.AddScoped<AsientoRepository>();
builder.Services.AddScoped<IFuncionAsientosRepository>(sp => sp.GetRequiredService<AsientoRepository>());
builder.Services.AddScoped<IReservaAsientosRepository>(sp => sp.GetRequiredService<AsientoRepository>());
builder.Services.AddScoped<IReservasVencidasRepository>(sp => sp.GetRequiredService<AsientoRepository>());
builder.Services.AddScoped<ConsultarMapaSala>();
builder.Services.AddHostedService<LimpiezaReservas>();
builder.Services.AddScoped<IComplejoQueryRepository, UbicacionesRepository>();
builder.Services.AddScoped<CarteleraRepository>();
builder.Services.AddScoped<IPeliculaQueryRepository>(sp => sp.GetRequiredService<CarteleraRepository>());
builder.Services.AddScoped<IFuncionesCarteleraRepository>(sp => sp.GetRequiredService<CarteleraRepository>());
builder.Services.AddSingleton(new DisponibilidadDulceriaWeb(
    builder.Configuration.GetSection("Dulceria:ExclusionesWeb").Get<ExclusionesDulceriaWeb[]>() ?? [],
    builder.Configuration.GetSection("Dulceria:SurtidosWeb").Get<SurtidoDulceriaWeb[]>() ?? []));
builder.Services.AddScoped<DulceriaRepository>();
builder.Services.AddScoped<IDulceriaCatalogoRepository>(sp => sp.GetRequiredService<DulceriaRepository>());
builder.Services.AddScoped<ConsultarUbicaciones>();
builder.Services.AddScoped<ConsultarCartelera>();
builder.Services.AddScoped<ConsultarTrailer>();
builder.Services.AddHttpClient("trailers").ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false });
var ffmpegLocal = Path.Combine(AppContext.BaseDirectory, OperatingSystem.IsWindows() ? "ffmpeg.exe" : "ffmpeg");
builder.Services.AddSingleton<ITrailerCompatible>(sp => new TrailerCompatible(
    sp.GetRequiredService<IHttpClientFactory>().CreateClient("trailers"),
    builder.Configuration["Trailers:FfmpegPath"] ?? (File.Exists(ffmpegLocal) ? ffmpegLocal : "ffmpeg"),
    sp.GetRequiredService<ILogger<TrailerCompatible>>()));
builder.Services.AddScoped<IContenidoRepository, ContenidoRepository>();
builder.Services.AddScoped<ConsultarContenido>();
builder.Services.AddScoped<ConsultarDulceria>();
builder.Services.AddSingleton<INotificadorSala, NotificadorSala>();
builder.Services.AddHealthChecks().AddCheck<PostgresHealthCheck>("postgres", timeout: TimeSpan.FromSeconds(5));

var app = builder.Build();
app.UseExceptionHandler();
app.UseStatusCodePages();
app.UseCors();
app.UseAuthentication();
app.UseAuthorization();
if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}
app.MapHub<SalaHub>("/hubs/sala");
app.MapControllers();
app.MapHealthChecks("/api/v1/health");
app.Run();

internal sealed class ErroresAplicacionHandler(IProblemDetailsService problemDetails) : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext context, Exception error, CancellationToken token)
    {
        var estado = error switch
        {
            ConflictoCompra => StatusCodes.Status409Conflict,
            CorreoOtpNoDisponible => StatusCodes.Status503ServiceUnavailable,
            TrailerCompatibleNoDisponible => StatusCodes.Status503ServiceUnavailable,
            _ => (int?)null
        };
        if (estado is not int statusCode) return false;
        context.Response.StatusCode = statusCode;
        return await problemDetails.TryWriteAsync(new() { HttpContext = context,
            ProblemDetails = new() { Status = statusCode, Title = error.Message } });
    }
}
