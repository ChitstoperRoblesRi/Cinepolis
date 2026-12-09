const test = require('node:test');
const assert = require('node:assert/strict');
const {createHmac, randomUUID} = require('node:crypto');
const base = 'http://127.0.0.1:55490/api/v1';
function sesion(id) {
  const b64 = data => Buffer.from(JSON.stringify(data)).toString('base64url');
  const claims = b64({alg:'HS256',typ:'JWT'}) + '.' + b64({
    sub:String(id), iss:'Cinepolis.API', aud:'Cinepolis.Club', exp:Math.floor(Date.now()/1000)+120
  });
  const firma = createHmac('sha256',Buffer.from(process.env.Jwt__ClaveBase64,'base64')).update(claims).digest('base64url');
  return {Authorization:'Bearer '+claims+'.'+firma};
}
async function saldo(id) {
  const res = await fetch(base+'/club/perfil',{headers:sesion(id)});
  const body = await res.text();
  assert.equal(res.status,200,body.slice(0,500));
  const perfil = JSON.parse(body);
  assert.equal(perfil.socioId,id);
  return perfil.puntosAcumulados;
}
async function compra(id,formaPago='Puntos',cantidad=1,clave=randomUUID()) {
  const res = await fetch(base+'/ordenes/checkout',{
    method:'POST', headers:{...sesion(id),'Content-Type':'application/json','Idempotency-Key':clave},
    body:JSON.stringify({complejoId:1,asientos:[],productos:[{productoId:1,cantidad}],
      pago:{formaPago,totalEsperado:50*cantidad,aceptaTerminos:true}})
  });
  return {status:res.status, body:await res.json()};
}
function aceptada(res,total) {
  assert.equal(res.status,200,JSON.stringify(res.body).slice(0,600));
  assert.equal(res.body.ticket.orden.importeTotal,total);
  assert.ok(res.body.folio);
}
function sinSaldo(res) {
  assert.equal(res.status,409);
  assert.match(JSON.stringify(res.body),/saldo vigente/i);
}

test('una compra de 100 al 5% eleva el saldo de 45 a 50 y habilita un canje de 50',async () => {
  assert.equal(await saldo(11),45);
  aceptada(await compra(11,'Tarjeta',2),100);
  assert.equal(await saldo(11),50);
  aceptada(await compra(11),50);
  assert.equal(await saldo(11),0);
});
test('canjear el saldo exacto descuenta los puntos en el perfil',async () => {
  assert.equal(await saldo(12),50);
  aceptada(await compra(12),50);
  assert.equal(await saldo(12),0);
});
for (const [id,inicial,caso] of [[13,50,'vencido'],[14,49,'insuficiente']]) {
  test('el checkout rechaza un saldo '+caso,async () => {
    sinSaldo(await compra(id));
    const res = await fetch(base+'/ordenes',{headers:sesion(id)});
    assert.equal(res.status,200);
    assert.deepEqual(await res.json(),[]);
    if(id===14) assert.equal(await saldo(id),inicial);
  });
}
test('un reintento de pago con puntos devuelve el folio original',async () => {
  const clave = randomUUID();
  const a = await compra(15,'Puntos',1,clave);
  const b = await compra(15,'Puntos',1,clave);
  aceptada(a,50);
  aceptada(b,50);
  assert.equal(a.body.folio,b.body.folio);
});
test('dos compras distintas por 50 solo pueden gastar una vez un saldo de 50',async () => {
  const intentos = await Promise.all([compra(16),compra(16)]);
  assert.deepEqual(intentos.map(x=>x.status).sort(),[200,409]);
  sinSaldo(intentos.find(x=>x.status===409));
});
