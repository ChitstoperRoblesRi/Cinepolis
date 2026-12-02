using Cinepolis.Application;
using Cinepolis.Domain;
using Cinepolis.Infrastructure;
using Dapper;
using Npgsql;
using Microsoft.AspNetCore.DataProtection;

// Fixed throwaway endpoint. Never take the application's connection string.
var cs = new NpgsqlConnectionStringBuilder {
    Host = "127.0.0.1", Port = 55489, Username = "qa", Database = "club_race_test_" +
        (Guid.TryParse(Environment.GetEnvironmentVariable("CLUB_QA_RUN"),out var run) ? run.ToString("N") : "v2"),
    Timezone = "Pacific/Honolulu", ApplicationName = "club-race-test", Timeout = 5
}.ConnectionString;
using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(40));
var ct = timeout.Token;
await using var factory = new NpgsqlConnectionFactory(cs);
await using var admin = await factory.OpenAsync(ct);
void Check(bool ok, string condition) { if (!ok) throw new Exception(condition); }
Check(await admin.ExecuteScalarAsync<bool>("select extract(isodow from current_date)=2"), "La sesión de prueba requiere martes.");
await admin.ExecuteAsync(await File.ReadAllTextAsync(Path.Combine(AppContext.BaseDirectory,"fixture.sql"), ct));
var qr = new GeneradorQr(new EphemeralDataProtectionProvider());
var unit = new DapperUnitOfWork(factory, new DulceriaRepository(factory,null!,null!));
var service = new ServicioOrdenes(new OrdenRepository(factory),qr,new SinRed(),unit,
    new OrdenCompraBuilder(null!,qr,null!),new PoliticaPago(true),new CanjeClub(1,[new(1,1,100)]));
async Task<bool> Comprar(int par)
{
    try
    {
        var compra = new Checkout(1,"qa",[new(par*2-1,1),new(par*2,1)],[],
            new PagoCompra("Tarjeta", TotalEsperado:110),BeneficioClub:"martes");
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
var combo = new CanjeClub(0,[],1,[new(1,1,75,[new(1,1,[10],95)])]);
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
    public Task<bool> PuedeCanjearAsync(int socioId,int funcionId,int promocionId,bool lunes)=>Task.FromResult(lunes);
    public Task<Ticket?> RecuperarIntentoAsync(IntentoPago i,int? s)=>throw new NotSupportedException();
    public Task ValidarVipAsync(DestinoVip d,int c,int? s)=>throw new NotSupportedException();
    public Task<DisponibilidadCompra> TomarReservasAsync(Checkout c,string x,int? s)=>throw new NotSupportedException();
    public Task<IReadOnlyList<SeleccionCatalogo>> CatalogoAsync(Checkout c)=>throw new NotSupportedException();
    public Task<SaldoClub?> ClubAsync(int? s)=>throw new NotSupportedException();
    public Task<Ticket> GuardarAsync(OrdenCotizada o,PagoCompra p,int? s,decimal? n,string m)=>throw new NotSupportedException();
}
sealed class SinRed : INotificadorVenta { public Task PublicarAsync(Ticket ticket) => Task.CompletedTask; }
