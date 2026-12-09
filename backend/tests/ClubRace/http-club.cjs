const assert = require('node:assert/strict');
const {createHmac} = require('node:crypto');
const {HubConnectionBuilder} = require(require.resolve('@microsoft/signalr',{paths:[__dirname+'/../../../frontend']}));
const base='http://127.0.0.1:55490';
const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const claims=encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:'1',iss:'Cinepolis.API',aud:'Cinepolis.Club',exp:Math.floor(Date.now()/1000)+120});
const jwt=claims+'.'+createHmac('sha256',Buffer.from(process.env.Jwt__ClaveBase64,'base64')).update(claims).digest('base64url');
async function main(){
  const hub=new HubConnectionBuilder().withUrl(base+'/hubs/sala').build();
  await hub.start();
  try {
    async function checkout(codigo,seats,productos,total,status){
      for(const seat of seats) assert.equal(await hub.invoke('SeleccionarAsiento',1,seat),true);
      const body={beneficioClub:codigo,funcionId:1,tokenReserva:await hub.invoke('ObtenerTokenReserva'),
        asientos:seats.map(asientoId=>({asientoId,tipoBoletoId:1})),productos,pago:{formaPago:'Tarjeta',totalEsperado:total,aceptaTerminos:true}};
      const response=await fetch(base+'/api/v1/ordenes/checkout',{method:'POST',
        headers:{Authorization:'Bearer '+jwt,'Content-Type':'application/json'},body:JSON.stringify(body)});
      const raw=await response.text();
      assert.equal(response.status,status,raw.slice(0,1200));
      if(status===200){const ticket=JSON.parse(raw);assert.ok(ticket.qrPayload);assert.equal(ticket.ticket.orden.importeTotal,total);}
      else for(const seat of seats) await hub.invoke('LiberarAsiento',1,seat);
    }
    const alimento=[{productoId:3,cantidad:1}];
    await checkout('lunes',[7,8],alimento,255,200);
    await checkout('lunes',[9,10],alimento,255,409);
    await checkout('bienvenida',[9,10],[],110,200);
    await checkout('bienvenida',[11,12],[],110,409);
    await checkout('cumpleanos',[11,12],[],110,200);
    await checkout('cumpleanos',[13,14],[],110,409);
    await checkout('boletos_semestre',[13,14],[],150,200);
    async function refill(key,folioOrigen='WEB-'+'B'.repeat(40),opciones=[]) {
      return fetch(base+'/api/v1/canjes/1/refill',{method:'POST',headers:{Authorization:'Bearer '+jwt,
        'Content-Type':'application/json','X-Cine-Key':key},
        body:JSON.stringify({folioOrigen,productoId:4,opciones})});
    }
    assert.equal((await refill('invalid')).status,401);
    const key=process.env.Canjes__Claves__1__Refill;
    assert.equal((await refill(key,undefined,[99])).status,409);
    const intentos=await Promise.all([refill(key),refill(key)]);
    assert.deepEqual(intentos.map(x=>x.status).sort(),[200,409],
      await Promise.all(intentos.map(x=>x.clone().text())).then(x=>x.join('\n').slice(0,1200)));
    const reposicion=intentos.find(x=>x.status===200);
    const raw=await reposicion.text();
    assert.equal(reposicion.status,200,raw.slice(0,1000));
    const ticket=JSON.parse(raw);
    assert.equal(ticket.ticket.orden.importeTotal,20);
    assert.ok(ticket.qrPayload);
    assert.equal((await refill(key,ticket.folio)).status,409);
    assert.equal((await refill(key)).status,409);
    assert.equal((await refill(key,undefined,[42])).status,409);
    for(const status of [200,200,409]){
      const variant=await refill(key,undefined,[41]);
      assert.equal(variant.status,status,await variant.text());
    }
    console.log('PASS HTTP refill de mostrador con ticket, cobro simulado y rechazo de doble uso');
    console.log('PASS HTTP socio autenticado: Combo Lunes, bienvenida, cumpleaños, cupos y precio semestral');
  } finally { await hub.stop(); }
}
main().catch(e=>{console.error(e);process.exitCode=1});
