const assert = require('node:assert/strict');
const {HubConnectionBuilder} = require(require.resolve('@microsoft/signalr', {paths:[__dirname+'/../../../frontend']}));
const base = 'http://127.0.0.1:55490';
async function buy(asientos, tokenReserva, total) {
  const response = await fetch(base+'/api/v1/ordenes/checkout', {
    method:'POST', headers:{'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()},
    body:JSON.stringify({complejoId:1,funcionId:asientos.length?1:null,tokenReserva,asientos,productos:[{productoId:1,cantidad:1}],pago:{formaPago:'Tarjeta',totalEsperado:total,aceptaTerminos:true}})
  });
  const body = await response.text();
  assert.equal(response.status,200,body.slice(0,1600));
  const sale = JSON.parse(body);
  assert.ok(sale.qrPayload);
  const receipt = await fetch(base+'/api/v1/ordenes/'+sale.folio);
  assert.equal(receipt.status,200);
  const {ticket} = await receipt.json();
  assert.equal(ticket.orden.importeTotal,total);
  assert.equal(ticket.boletos.length,asientos.length);
  assert.equal(ticket.productos[0].nombreProducto,'Agua QA');
  console.log('PASS HTTP',asientos.length?'mixta':'solo alimentos',total);
  return sale.qrPayload;
}
(async()=>{
  const post = (route,data) => fetch(base+'/api/v1/'+route,{method:'POST',
    headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  const origen={folioOrigen:'WEB-'+'A'.repeat(40),complejoId:2};
  const options=await post('ordenes/entrega-vip/opciones',origen);
  const optionBody=await options.text();
  assert.equal(options.status,200,optionBody.slice(0,1500));
  const available=JSON.parse(optionBody);
  assert.equal(available.habilitada,true);
  assert.deepEqual(available.butacas.map(b=>b.asientoId),[21]);
  const destino={folioOrigen:origen.folioOrigen,funcionId:2,asientoId:21};
  const pedido={complejoId:2,asientos:[],productos:[{productoId:1,cantidad:1}],pago:{formaPago:'Tarjeta',totalEsperado:65,aceptaTerminos:true}};
  const rechazo = await post('ordenes/checkout',{...pedido,pago:{...pedido.pago,aceptaTerminos:false}});
  assert.equal(rechazo.status,400);
  assert.ok((await rechazo.json()).errors.AceptaTerminos);
  assert.equal((await post('ordenes/checkout',{...pedido,entregaVip:{...destino,asientoId:7}})).status,409);
  const vip=await post('ordenes/checkout',{...pedido,entregaVip:destino});
  const vipBody=await vip.text();
  assert.equal(vip.status,200,vipBody.slice(0,1500));
  const ventaVip=JSON.parse(vipBody);
  const guardado=await fetch(base+'/api/v1/ordenes/'+ventaVip.folio);
  const {ticket:ticketVip}=await guardado.json();
  assert.deepEqual(ticketVip.entregaVip,destino);
  assert.equal(ticketVip.boletos.length,0);
  assert.equal(ticketVip.orden.importeTotal,65);
  console.log('PASS HTTP opciones VIP, validación de butaca y entrega persistida sin comprar otro boleto');
  assert.equal((await fetch(base+'/api/v1/club/beneficios/cupos/1')).status,401);
  const catalog = await fetch(base+'/api/v1/dulceria?complejoId=1');
  assert.equal(catalog.status,200);
  const products = (await catalog.json()).flatMap(c=>c.productos);
  assert.ok(products.some(p=>p.productoId===1));
  assert.ok(!products.some(p=>p.productoId===2));
  const excluded = await fetch(base+'/api/v1/ordenes/checkout',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({complejoId:1,asientos:[],productos:[{productoId:2,cantidad:1}],pago:{formaPago:'Tarjeta',totalEsperado:50,aceptaTerminos:true}})});
  assert.equal(excluded.status,409);
  console.log('PASS HTTP producto excluido en catálogo y checkout');
  await buy([],null,50);
  const hub = new HubConnectionBuilder().withUrl(base+'/hubs/sala').build();
  await hub.start();
  try {
    assert.equal(await hub.invoke('SeleccionarAsiento',1,7),true);
    const qr=await buy([{asientoId:7,tipoBoletoId:1}],await hub.invoke('ObtenerTokenReserva'),155);
    async function scan(route,key,asientoId) {
      return (await fetch(base+'/api/v1/canjes/1/'+route,{method:'POST',
        headers:{'Content-Type':'application/json','X-Cine-Key':key},body:JSON.stringify({qr,asientoId})})).status;
    }
    assert.equal(await scan('entrega','invalida'),401);
    for(const [route,operation,seat] of [['preparacion','Preparar'],['entrega','Entregar'],['acceso','Acceder',7]]) {
      const key=process.env['Canjes__Claves__1__'+operation];
      assert.equal(await scan(route,key,seat),204);
      assert.equal(await scan(route,key,seat),409);
    }
    console.log('PASS HTTP lectores y rechazo de canjes repetidos');
    for(let seat=8;seat<=16;seat++) assert.equal(await hub.invoke('SeleccionarAsiento',1,seat),true);
    const last=await Promise.all([17,18].map(seat=>hub.invoke('SeleccionarAsiento',1,seat)));
    assert.deepEqual(last.sort(),[false,true]);
    console.log('PASS SignalR máximo de diez reservas');
  } finally {await hub.stop();}
})().catch(e=>{console.error(e);process.exitCode=1;});
