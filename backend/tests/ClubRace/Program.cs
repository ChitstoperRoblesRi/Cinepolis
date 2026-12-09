using Cinepolis.Application;
using Cinepolis.Domain;
using Cinepolis.Infrastructure;
using Dapper;
using Npgsql;
using Microsoft.AspNetCore.DataProtection;

if (args is ["--solo-club"] or ["--solo-club", "--smtp-local"])
{
    await PruebasAccesoClub.EjecutarAsync(conSmtpLocal: args.Length == 2);
    await PruebasPromocionesClub.EjecutarAsync();
    return;
}

PruebasDulceria.Ejecutar();
PruebasPromociones.Ejecutar();
if (args is ["--solo-dulceria"]) return;
if (args is ["--catalogo-lectura", var config, var complejo])
{
    await PruebaCatalogoLectura.Verificar(config, complejo == "todos" ? null : int.Parse(complejo));
    return;
}

// Fixed throwaway endpoint. Never take the application's connection string.
var cs = new NpgsqlConnectionStringBuilder {
    Host = "127.0.0.1", Port = 55489, Username = "qa", Database = "club_race_test_" +
        (Guid.TryParse(Environment.GetEnvironmentVariable("CLUB_QA_RUN"),out var run) ? run.ToString("N") : "v2"),
    Timezone = Environment.GetEnvironmentVariable("CLUB_QA_TIMEZONE") ?? "Pacific/Honolulu",
    ApplicationName = "club-race-test", Timeout = 5
}.ConnectionString;
using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(40));
var ct = timeout.Token;
await using var factory = new NpgsqlConnectionFactory(cs);
await using var admin = await factory.OpenAsync(ct);
void Check(bool ok, string condition) { if (!ok) throw new Exception(condition); }
Check(await admin.ExecuteScalarAsync<bool>("select extract(isodow from current_date)=2"), "La sesión de prueba requiere martes.");
await admin.ExecuteAsync(await File.ReadAllTextAsync(Path.Combine(AppContext.BaseDirectory,"fixture.sql"), ct));
var qr = new GeneradorQr(new EphemeralDataProtectionProvider(),
    new Microsoft.Extensions.Configuration.ConfigurationBuilder().Build(), new EntornoDesarrollo());
var unit = new DapperUnitOfWork(factory, new DulceriaRepository(factory, null!));
var service = new ServicioOrdenes(new OrdenRepository(factory),qr,new SinRed(),unit,
    new OrdenCompraBuilder(null!,qr,null!),new PoliticaPago(true),new CanjeClub(1,[new(1,1,100)]));
async Task<bool> Comprar(int par)
{
    try
    {
        var compra = new Checkout(1,"qa",[new(par*2-1,1),new(par*2,1)],[],
            new PagoCompra("Tarjeta", Nombre:"Nombre enviado", Correo:"externo@example.test", TotalEsperado:110, AceptaTerminos:true),BeneficioClub:"martes");
        var clave = Guid.NewGuid();
        var ticket = await service.ComprarAsync(compra,()=>par.ToString(),1,ct,clave);
        var repetido = await service.ComprarAsync(compra,()=>throw new Exception("Se reabrió la reserva"),1,ct,clave);
        Check(repetido.Folio == ticket.Folio,"Reintento con otro folio");
        try {
            await service.ComprarAsync(compra with { BeneficioClub=null },()=>par.ToString(),1,ct,clave);
            throw new Exception("Clave reutilizada con otro carrito");
        } catch(ConflictoCompra e) when(e.Message.Contains("otra solicitud")) { }
        Check(ticket.Ticket.Orden.ImporteTotal == 110 && ticket.Ticket.Orden.CargoServicio == 10
            && ticket.Ticket.Boletos.Select(x=>x.PrecioUnitario).Order().SequenceEqual(new decimal[]{0,100})
            && ticket.QrPayload.Length > 0, "Ticket incorrecto");
        return true;
    }
    catch(ConflictoCompra e) when(e.Message.Contains("cupo diario")) { return false; }
}
Check(await Comprar(1),"Falló el canje individual");
await using var gate = await admin.BeginTransactionAsync(ct);
await admin.ExecuteAsync("select socio_id from cuenta_club where socio_id=1 for update",transaction:gate);
var a = Comprar(2);
var b = Comprar(3);
await using var observer = await factory.OpenAsync(ct);
while (await observer.ExecuteScalarAsync<int>("select count(*) from pg_stat_activity where application_name='club-race-test' and wait_event_type='Lock' and query like '%FOR UPDATE OF c%'") < 2)
{
    if(a.IsCompleted || b.IsCompleted) throw new Exception("No llegaron ambas solicitudes al bloqueo", a.Exception ?? b.Exception);
    await Task.Delay(20,ct);
}
await gate.CommitAsync(ct);
var outcomes = await Task.WhenAll(a,b);
Check(outcomes.Count(x=>x)==1,"No se respetó el último cupo");
var perdedor = outcomes[0] ? 3 : 2;
Check(await observer.ExecuteScalarAsync<bool>("""
    select (select count(*) from venta)=5 and (select count(*) from detalle_venta_promocion)=5
      and (select count(*) from folio)=2 and (select count(*) from detalle_venta_boleto)=4
      and (select count(*) from detalle_puntos)=2
      and (select count(*) from pago where proveedor='Simulacion' and idempotency_key is not null)=2
      and (select count(*) from asiento where estado='vendido')=4
      and (select count(*) from asiento where asiento_id in (@A,@B) and estado='reservado')=2
      and (select count(*) from carrito where carrito_id in (@A,@B) and estado='activo')=2
    """,new { A=perdedor*2-1,B=perdedor*2 }),"Persistencia o rollback incorrectos");
Check(await observer.ExecuteScalarAsync<int>("select count(*) from venta where nombre_comprador='Socio QA' and correo_comprador='qa@example.test'")==2,
    "La compra debe guardar los datos del socio autenticado.");
Console.WriteLine("PASS canje individual: 100 + 0 + 10 = 110; concurrencia: dos bloqueados, un éxito, un rechazo; cinco canjes, rollback verificado.");
var origen = await admin.QuerySingleAsync<string>("select f.codigo from folio f join detalle_venta_boleto b using(venta_id) where b.asiento_id=1");
await admin.ExecuteAsync("update complejo set tipo_complejo='VIP'; insert into producto_dulceria values(1,'QA')");
var destino = new DestinoVip(origen,1,1);
var entrega = await unit.EjecutarAsync(async tx => {
    await tx.ValidarVipAsync(destino,1,1);
    return await tx.GuardarAsync(new OrdenCotizada(0,50,50,FolioCompra.Crear().Valor,[],[new(1,1,50,[])])
        {EntregaVip=destino,ComplejoId=1},new PagoCompra("Tarjeta"),1,null,"acumulacion");
},ct);
Check(entrega.EntregaVip == destino && entrega.Boletos.Count==0 && entrega.Productos.Count==1,"No se recuperó la entrega VIP");
try {
    await unit.EjecutarAsync(async tx => {await tx.ValidarVipAsync(destino with { AsientoId=3 },1,1);return true;},ct);
    throw new Exception("Aceptó asiento de otra venta");
} catch(ConflictoCompra) { }
Console.WriteLine("PASS VIP: venta de alimentos, destino recuperado y butaca ajena rechazada.");
async Task VentaClub(string medio, string movimiento)
{
    await unit.EjecutarAsync(async tx => {
        await tx.ClubAsync(1);
        return await tx.GuardarAsync(new OrdenCotizada(0,50,50,FolioCompra.Crear().Valor,[],[new(1,1,50,[])])
            {ComplejoId=1}, new PagoCompra(medio),1,medio=="Puntos"?50:2.5m,movimiento);
    },ct);
}
await VentaClub("Puntos","canje");
Check(await admin.ExecuteScalarAsync<int>("select visitas_semestre_actual from cuenta_club where socio_id=1")==0,"Canje sumó visita");
await Task.WhenAll(VentaClub("Tarjeta","acumulacion"),VentaClub("Tarjeta","acumulacion"));
Check(await admin.ExecuteScalarAsync<int>("select visitas_semestre_actual from cuenta_club where socio_id=1")==1,"Reinicio semestral o deduplicación diaria incorrectos");
Console.WriteLine("PASS Club: canje con puntos excluido, primera visita del semestre y concurrencia del mismo día.");
await admin.ExecuteAsync("""
    update venta v set fecha_venta=fecha_venta-interval '1 day'
    from detalle_puntos dp where dp.venta_id=v.venta_id and dp.tipo_movimiento='acumulacion'
      and not exists(select 1 from detalle_venta_promocion promo where promo.venta_id=v.venta_id)
    """);
await VentaClub("Tarjeta","acumulacion");
Check(await admin.ExecuteScalarAsync<int>("select visitas_semestre_actual from cuenta_club where socio_id=1")==2,
    "Una compra de otro día debe sumar una visita.");
Console.WriteLine("PASS Club: tres compras ordinarias en dos días suman dos visitas.");
foreach (var (visitas,nivel) in new[]{(11,1),(12,2),(23,2),(24,3)})
{
    await admin.ExecuteAsync("""
        with historicas as (
            insert into venta(socio_id,fecha_venta)
            select 1, (statement_timestamp() AT TIME ZONE 'America/Mexico_City')::date-i
            from generate_series(1,@Visitas) i
            returning venta_id
        )
        insert into detalle_puntos select venta_id,1,1,'acumulacion' from historicas
        """,new { visitas });
    await unit.EjecutarAsync(tx=>tx.ClubAsync(1),ct);
    Check(await admin.ExecuteScalarAsync<int>("select nivel_id from cuenta_club where socio_id=1")==nivel,
        "La última visita del día debe madurar durante 24 horas");
}
await admin.ExecuteAsync("""
    update venta v set fecha_venta=fecha_venta-interval '6 months' where v.socio_id=1
        and not exists(select 1 from detalle_venta_promocion promo where promo.venta_id=v.venta_id);
    update cuenta_club set semestre_actual='2000-1',visitas_semestre_actual=12,nivel_id=1 where socio_id=1
    """);
await unit.EjecutarAsync(tx=>tx.ClubAsync(1),ct);
Check(await admin.ExecuteScalarAsync<bool>("select nivel_id=3 and visitas_semestre_actual=0 from cuenta_club where socio_id=1"),
    "Conservación del nivel ganado en el semestre anterior");
Console.WriteLine("PASS niveles: umbrales de 12 y 24, espera de 24 horas y conservación semestral.");
await admin.ExecuteAsync("""
    insert into cuenta_club(socio_id,nivel_id,numero_tarjeta,puntos_acumulados,puntos_vencen_fecha)
    values (3,1,'QA-FUNCION',500,current_date+30);
    insert into funcion(funcion_id,sala_id,formato_id,pelicula_id,activa,es_preventa,fecha_funcion,hora_inicio)
    values (3,1,1,1,true,false,(statement_timestamp() at time zone 'America/Mexico_City')::date+1,'23:59:59');
    insert into asiento values (30,3,'vendido','A','A',1,'30'),(31,3,'vendido','A','A',2,'31');
    with anticipada as (
        insert into venta(socio_id,fecha_venta)
        select 3,(statement_timestamp() at time zone 'America/Mexico_City')::date-i from generate_series(1,2) i
        returning venta_id
    ), boleto as (
        insert into detalle_venta_boleto(venta_id,asiento_id,tipo_boleto_id,precio_unitario)
        select venta_id,29 + row_number() over (order by venta_id),1,100 from anticipada
    ) insert into detalle_puntos select venta_id,3,1,'acumulacion' from anticipada;
    """);
await unit.EjecutarAsync(tx => tx.ClubAsync(3), ct);
Check(await admin.ExecuteScalarAsync<int>("select visitas_semestre_actual from cuenta_club where socio_id=3") == 0,
    "Una compra anticipada no debe sumar visita antes del día de la función");
await admin.ExecuteAsync("""
    update funcion set fecha_funcion=(statement_timestamp() at time zone 'America/Mexico_City')::date where funcion_id=3
    """);
await unit.EjecutarAsync(tx => tx.ClubAsync(3), ct);
Check(await admin.ExecuteScalarAsync<int>("select visitas_semestre_actual from cuenta_club where socio_id=3") == 1,
    "Dos compras en fechas distintas para la misma fecha de función deben sumar una visita");
Console.WriteLine("PASS visitas Club: una sola visita el día de la función, aunque se haya comprado en dos días distintos.");
await admin.ExecuteAsync("""
    update complejo set cargo_lentes_3d=10 where complejo_id=1;
    update formato_sala set nombre_formato='3D' where formato_id=1;
    insert into asiento values (32,1,'reservado','A','C',1,'32'),(33,1,'reservado','A','C',2,'33');
    insert into carrito values (32,'activo',null,'sala:puntos',localtimestamp+interval '15 minutes'),
        (33,'activo',null,'sala:puntos',localtimestamp+interval '15 minutes');
    insert into detalle_carrito values (32,'boleto',32),(33,'boleto',33);
    """);
var mixta = await service.ComprarAsync(new Checkout(1,"qa",[new(32,1),new(33,1)],[],
    new PagoCompra("Tarjeta", TotalEsperado:230, PuntosAsientos:[32], AceptaTerminos:true, TarjetaPagoUltimos4:"1234")),
    () => "puntos", 3, ct, Guid.NewGuid());
Check(mixta.Ticket.PuntosCanjeados == 115m && mixta.Ticket.PuntosAcreditados == 5.5m && mixta.Ticket.Orden.ImporteTotal == 230m,
    "El canje parcial debe cubrir boleto, servicio y lentes; excluye servicio del abono");
Check(await admin.ExecuteScalarAsync<bool>("""
    select (select count(*) from pago where proveedor='Simulacion' and monto=115 and respuesta_proveedor->>'tarjetaPagoUltimos4'='1234' and venta_id=f.venta_id)=1
      and (select count(*) from pago where proveedor='Club' and monto=115 and not (respuesta_proveedor ? 'tarjetaPagoUltimos4') and venta_id=f.venta_id)=1
    from folio f where f.codigo=@Folio
    """, new { mixta.Folio }), "El pago mixto debe guardar la terminación solo en el pago con tarjeta");
Console.WriteLine("PASS pago mixto: boleto de $100, servicio de $5 y lentes de $10 cubiertos con puntos.");
var opciones = await unit.EjecutarAsync(tx => tx.ConsultarVipAsync(origen, 1, 1), ct);
Check(opciones.Habilitada && opciones.Butacas.Select(b => b.AsientoId).SequenceEqual(new[]{1,2}), "Consulta de butacas VIP");
var ajenas = await unit.EjecutarAsync(tx => tx.ConsultarVipAsync(origen, 1, 2), ct);
Check(ajenas.Butacas.Count == 0, "Consulta expuso un boleto ajeno");
await admin.ExecuteAsync(await File.ReadAllTextAsync(Path.Combine(AppContext.BaseDirectory,"seguimiento.sql"), ct));
await admin.ExecuteAsync("""
    insert into detalle_venta_producto(producto_id,cantidad,precio_unitario,venta_id)
    select 1,1,50,venta_id from folio where codigo=@Origen
    """, new { origen });
var canjes = new CanjeComprobante(factory);
Task<bool> Canjear(OperacionComprobante operacion, int? asiento = null, int cine = 1) =>
    canjes.RegistrarAsync(origen, cine, operacion, asiento, ct);
Check(!await Canjear(OperacionComprobante.Entregar), "Entregó sin preparación");
Check(!await Canjear(OperacionComprobante.Preparar, cine: 2), "Aceptó otro complejo");
var preparaciones = await Task.WhenAll(Canjear(OperacionComprobante.Preparar), Canjear(OperacionComprobante.Preparar));
Check(preparaciones.Count(x => x) == 1, "Preparación duplicada");
var entregas = await Task.WhenAll(Canjear(OperacionComprobante.Entregar), Canjear(OperacionComprobante.Entregar));
Check(entregas.Count(x => x) == 1, "Entrega duplicada");
var accesos = await Task.WhenAll(Canjear(OperacionComprobante.Acceder,1), Canjear(OperacionComprobante.Acceder,1));
Check(accesos.Count(x => x) == 1 && await Canjear(OperacionComprobante.Acceder,2), "Acceso duplicado o segundo boleto inválido");
Console.WriteLine("PASS mismo folio: preparación, entrega y acceso por asiento independientes; duplicados concurrentes rechazados.");
var web = new DisponibilidadDulceriaWeb([new(1,[20])],[new(1,[10,20]),new(2,Habilitada:false)]);
Check(web.Permite(1,10) && !web.Permite(1,20) && !web.Permite(1,30) && !web.Permite(2,10) && web.Permite(3,10),
    "Reglas de surtido web");
var combo = new CanjeClub(0,[],1,[new(1,1,75,[new(1,1,95,[10])])]);
var ordenCombo = new OrdenCotizada(10,350,360,"QA",[new(1,1,100,5),new(2,1,100,5)],[new(1,1,150,[10])]);
var compraCombo = new Checkout(1,"qa",[new(1,1),new(2,1)], [new(1,1,Opciones:[10])],new("Tarjeta",TotalEsperado:255),BeneficioClub:"lunes");
var cotizada = await combo.AplicarAsync(new CupoLunes(),compraCombo,ordenCombo,1);
Check(cotizada.Total==255 && cotizada.Subtotal==245 && cotizada.PromocionId==1,"Cotización lunes");
foreach(var invalida in new[]{compraCombo with {Pago=new("Puntos",TotalEsperado:255)}, compraCombo with {Pago=new("Tarjeta",TotalEsperado:245)}}) {
    try {await combo.AplicarAsync(new CupoLunes(),invalida,ordenCombo,1);throw new Exception("Aceptó pago o total inválido");}
    catch(ConflictoCompra) { }
}
Console.WriteLine("PASS regla Lunes: variante exacta, cargo separado, puntos y total discrepante rechazados.");
sealed class CupoLunes : ITransaccionOrden {
    public Task<bool> PuedeCanjearBoletoAsync(int socioId,OfertaBoletoClub oferta,int unidades)=>throw new NotSupportedException();
    public Task<bool> PuedeCanjearAsync(int socioId,int funcionId,int promocionId,bool lunes)=>Task.FromResult(lunes);
    public Task<int?> CupoPromocionAsync(int socioId,int funcionId,int promocionId,bool lunes)=>Task.FromResult<int?>(lunes ? 1 : null);
    public Task<Ticket?> RecuperarIntentoAsync(IntentoPago i,int? s)=>throw new NotSupportedException();
    public Task ValidarVipAsync(DestinoVip d,int c,int? s)=>throw new NotSupportedException();
    public Task<OpcionesEntregaVip> ConsultarVipAsync(string f,int c,int? s)=>throw new NotSupportedException();
    public Task<DisponibilidadCompra> TomarReservasAsync(Checkout c,string x,int? s)=>throw new NotSupportedException();
    public Task<IReadOnlyList<SeleccionCatalogo>> CatalogoAsync(Checkout c)=>throw new NotSupportedException();
    public Task<SaldoClub?> ClubAsync(int? s)=>throw new NotSupportedException();
    public Task<Ticket> GuardarAsync(OrdenCotizada o,PagoCompra p,int? s,decimal? n,string m,decimal c=0m)=>throw new NotSupportedException();
    public Task<ContextoPromocion?> ContextoPromocionAsync(int? f,int? c,int? s)=>throw new NotSupportedException();
    public Task<IReadOnlyList<ReglaPromocion>> ReglasPromocionAsync(int c,DateOnly f)=>throw new NotSupportedException();
    public Task<IReadOnlyDictionary<int,int>> UsosPromocionAsync(IReadOnlyList<ReglaPromocion> r,int? s,string? h)=>throw new NotSupportedException();
    public Task<IReadOnlyList<FolioPromocion>> FoliosPromocionAsync(IReadOnlyList<string> c,IReadOnlyList<int> m,bool b)=>throw new NotSupportedException();
    public Task BloquearTarjetaAsync(string h)=>throw new NotSupportedException();
    public Task<IReadOnlyList<Tarifa>> TarifasCotizacionAsync(int f,IReadOnlyList<BoletoCompra> a)=>throw new NotSupportedException();
}
sealed class SinRed : INotificadorVenta { public Task PublicarAsync(Ticket ticket) => Task.CompletedTask; }
sealed class EntornoDesarrollo : Microsoft.Extensions.Hosting.IHostEnvironment
{
    public string EnvironmentName { get; set; } = "Development";
    public string ApplicationName { get; set; } = "ClubRace";
    public string ContentRootPath { get; set; } = AppContext.BaseDirectory;
    public Microsoft.Extensions.FileProviders.IFileProvider ContentRootFileProvider { get; set; } = new Microsoft.Extensions.FileProviders.NullFileProvider();
}
