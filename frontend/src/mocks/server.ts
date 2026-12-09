/**
 * Backend simulado con el contrato de la API del equipo: rutas REST, Problem Details y los métodos del hub `SalaHub`.
 * Socios y órdenes se guardan en `localStorage` para que recargar la página no los pierda; los apartados viven en
 * memoria y, como en el servidor real, pertenecen a la conexión que los pidió.
 */
import { DEFAULT_TIME_ZONE, addDays, dateInZone } from '@/shared/lib/datetime'
import * as M from '@/adapters/cinepolis/mappers'
import { CLUB_LEVELS } from '@/adapters/cinepolis/content'
import type * as D from '@/adapters/cinepolis/dto'
import { asientos, CIUDADES, COMPLEJOS, DULCERIA, formatos, funciones, PELICULAS, tarifas, vendidoDeOrigen, type Funcion, type Pelicula } from './data'

export interface Reply { status: number; body?: unknown }
export interface Request { method: string; path: string; query: URLSearchParams; body: unknown; token: string | null }

const STORAGE_KEY = 'cinepolis.simulador'
const HOLD_MS = 7 * 60_000
const TOKEN_MS = 6 * 60_000
const OTP_MS = 10 * 60_000
const OTRO_CLIENTE = 'otro-cliente'

interface Socio {
  socioId: number; correo: string; usuarioCc: string; nombre: string; apellidos: string; fechaNacimiento: string | null
  /** Tarjeta física vinculada; las digitales usan un número derivado del id. */
  numeroTarjeta?: string
  genero?: string | null; codigoPostal?: string | null; telefono?: string | null
}
interface Orden { folio: string; socioId: number | null; asientos: number[]; digital: D.TicketDigital }
interface Guardado { socios: Socio[]; ordenes: Orden[] }

function leer(): Guardado {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<Guardado>
    return { socios: data.socios ?? [], ordenes: data.ordenes ?? [] }
  } catch { return { socios: [], ordenes: [] } }
}
const db = leer()
const guardar = () => { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(db)) } catch { /* Sin almacenamiento dura lo que la pestaña. */ } }

const vendidos = new Set(db.ordenes.flatMap(orden => orden.asientos))
const apartados = new Map<number, { funcionId: number; conexion: string; hasta: number }>()
const codigos = new Map<string, { codigo: string; hasta: number; pedido: number; intentos?: number }>()
const credenciales = new Map<string, { conexion: string; hasta: number }>()

const ok = (body?: unknown, status = 200): Reply => ({ status, body })
const problem = (status: number, title: string, errors?: Record<string, string[]>): Reply => ({ status, body: { status, title, ...(errors ? { errors } : {}) } })
const texto = (valor: unknown) => typeof valor === 'string' ? valor.trim() : ''
const correoNormal = (correo: unknown) => texto(correo).toLowerCase()

/** `YYYY-MM-DDTHH:mm:ss` en la hora local de los complejos, como lo guarda PostgreSQL. */
const horaLocal = (instante = new Date()) => new Intl.DateTimeFormat('sv-SE', {
  timeZone: DEFAULT_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
}).format(instante).replace(' ', 'T')

const hex = (bytes: number) => [...crypto.getRandomValues(new Uint8Array(bytes))].map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase()

/* Estado de la sala y avisos del hub */

type Aviso = (cambio: D.CambioEstadoAsiento) => void
const oyentes = new Set<{ grupos: Set<number>; avisar: Aviso }>()

export function escuchar(grupos: Set<number>, avisar: Aviso): () => void {
  const oyente = { grupos, avisar }
  oyentes.add(oyente)
  return () => { oyentes.delete(oyente) }
}

function publicar(funcionId: number, asientoId: number) {
  const cambio = { funcionId, asientoId, estado: estado(asientoId) }
  for (const oyente of oyentes) if (oyente.grupos.has(funcionId)) oyente.avisar(cambio)
}

function estado(asientoId: number): string {
  if (vendidos.has(asientoId) || vendidoDeOrigen(asientoId)) return 'vendido'
  const apartado = apartados.get(asientoId)
  return apartado && apartado.hasta > Date.now() ? 'reservado' : 'disponible'
}

export function seleccionar(funcionId: number, asientoId: number, conexion: string, ms = HOLD_MS): boolean {
  const f = funciones().get(funcionId)
  if (!f || !asientos(f).some(item => item.asientoId === asientoId)) return false
  const actual = apartados.get(asientoId)
  if (estado(asientoId) !== 'disponible' && actual?.conexion !== conexion) return false
  apartados.set(asientoId, { funcionId, conexion, hasta: Date.now() + ms })
  publicar(funcionId, asientoId)
  return true
}

export function liberar(funcionId: number, asientoId: number, conexion: string): boolean {
  if (apartados.get(asientoId)?.conexion !== conexion) return false
  apartados.delete(asientoId)
  publicar(funcionId, asientoId)
  return true
}

/** Igual que `RenovarApartado` del hub: vuelve a dar el tiempo completo a los apartados vigentes de la conexión. */
export function renovar(funcionId: number, conexion: string, ms = HOLD_MS): number {
  let renovados = 0
  for (const apartado of apartados.values()) {
    if (apartado.conexion !== conexion || apartado.funcionId !== funcionId || apartado.hasta <= Date.now()) continue
    apartado.hasta = Date.now() + ms
    renovados++
  }
  return renovados
}

export function liberarConexion(conexion: string) {
  for (const [asientoId, apartado] of apartados) if (apartado.conexion === conexion) liberar(apartado.funcionId, asientoId, conexion)
}

export function credencial(conexion: string): string {
  const token = hex(16)
  credenciales.set(token, { conexion, hasta: Date.now() + TOKEN_MS })
  return token
}

/** Vence apartados y, de vez en cuando, otro cliente aparta un asiento de una sala abierta. */
export function barrer() {
  const ahora = Date.now()
  for (const [asientoId, apartado] of apartados) if (apartado.hasta <= ahora) {
    apartados.delete(asientoId)
    publicar(apartado.funcionId, asientoId)
  }
  const abiertas = [...new Set([...oyentes].flatMap(oyente => [...oyente.grupos]))]
  const funcionId = abiertas[Math.floor(Math.random() * abiertas.length)]
  const f = funcionId === undefined ? undefined : funciones().get(funcionId)
  if (!f || Math.random() > 0.35) return
  const libres = asientos(f).filter(item => estado(item.asientoId) === 'disponible')
  const elegido = libres[Math.floor(Math.random() * libres.length)]
  if (elegido) seleccionar(f.funcionId, elegido.asientoId, OTRO_CLIENTE, 15_000 + Math.random() * 30_000)
}

/* Lecturas */

function nombreComplejo(complejoId: number) { return COMPLEJOS.find(item => item.complejoId === complejoId)?.nombreComercial ?? '' }

function proximamente(): D.ProximoEstrenoDto[] {
  const hoy = dateInZone(new Date())
  // Como la API: las que aún no se estrenan (su primera función es de un día futuro).
  return PELICULAS.filter(peli => peli.desdeDia > 0).map(peli => ({
    peliculaId: peli.peliculaId, titulo: peli.titulo, clasificacion: peli.clasificacion, genero: peli.genero,
    duracionMin: peli.duracionMin, sinopsis: peli.sinopsis, categoria: peli.categoria, esEspecial: false,
    posterUrl: peli.posterUrl, bannerUrl: null, trailerUrl: peli.trailerUrl,
    primeraFuncion: addDays(hoy, peli.desdeDia), preventa: peli.categoria === 'Preventa'
  }))
}

/** Como `GET /contenido/promociones`: las generales y las de los complejos indicados (sin complejos, solo las generales). */
function promociones(complejos: number[]): D.PromocionDto[] {
  const hoy = dateInZone(new Date())
  const lista: (D.PromocionDto & { complejos: number[] })[] = [
    { promocionId: 1, nombrePromocion: '2x1 los martes', tipoPromocion: '2x1', descripcion: 'Dos boletos al precio de uno en salas tradicionales.',
      restricciones: 'No es acumulable. Válida en taquilla.', fechaInicioVigencia: hoy, fechaFinVigencia: addDays(hoy, 30), nivelClub: null, aplicaTodos: true, complejos: [] },
    { promocionId: 2, nombrePromocion: 'Combo socio Fan', tipoPromocion: 'precio_especial', descripcion: 'Combo pareja con 20 % de descuento para socios Fan.',
      restricciones: 'Solo en Xalapa Centro.', fechaInicioVigencia: hoy, fechaFinVigencia: null, nivelClub: 'Fan', aplicaTodos: false, complejos: [1] }
  ]
  return lista.filter(item => item.aplicaTodos || item.complejos.some(id => complejos.includes(id))).map(({ complejos: _complejos, ...dto }) => dto)
}

function cartelera(complejoId: number | null, fecha: string | null): D.CarteleraDto[] {
  const lista = [...funciones().values()].filter(f => (complejoId === null || f.sala.complejoId === complejoId) && (!fecha || f.fecha === fecha))
  return PELICULAS.flatMap(({ peliculaId, titulo, clasificacion, genero, duracionMin, categoria, posterUrl, trailerUrl }) => {
    const propias = lista.filter(f => f.pelicula.peliculaId === peliculaId)
    return propias.length ? [{ peliculaId, titulo, clasificacion, genero, duracionMin, categoria, posterUrl, trailerUrl, bannerUrl: null, formatos: formatos(propias) }] : []
  })
}

function detalle(peli: Pelicula): D.DetallePeliculaDto {
  const { categoria: _categoria, desdeDia: _desdeDia, ...datos } = peli
  return { ...datos, formatos: formatos([...funciones().values()].filter(f => f.pelicula.peliculaId === peli.peliculaId)) }
}

/** Cargo por lentes de las funciones 3D por complejo (`complejo.cargo_lentes_3d`); los demás no cobran. */
const LENTES_3D: Record<number, number> = { 1: 4, 3: 5 }
const lentes = (f: Funcion) => f.sala.formato === '3D' ? LENTES_3D[f.sala.complejoId] ?? 0 : 0

function mapa(f: Funcion): D.MapaSala {
  const lista = asientos(f)
  const cargoExtra = lentes(f)
  return {
    funcionId: f.funcionId,
    sala: { salaId: f.sala.salaId, complejoId: f.sala.complejoId, nombreSala: f.sala.nombreSala, tipoSala: f.sala.tipoSala, capacidadAsientos: lista.length },
    asientos: lista.map(item => ({ ...item, estado: estado(item.asientoId) })),
    tarifas: tarifas(f),
    cargoExtra, conceptoExtra: cargoExtra > 0 ? 'Lentes 3D' : null
  }
}

/** Semestre como número consecutivo: enero-junio y julio-diciembre. */
const semestre = (fecha: string) => Number(fecha.slice(0, 4)) * 2 + (Number(fecha.slice(5, 7)) > 6 ? 1 : 0)

/**
 * Saldo, visitas y nivel se calculan con las órdenes del socio. Abonos: `puntosAcreditados`; canjes: el total
 * de las órdenes pagadas con puntos. Como `cuenta_club.puntos_acumulados`, el saldo es entero.
 */
function perfil(socio: Socio): D.PerfilClub {
  const propias = db.ordenes.filter(orden => orden.socioId === socio.socioId).map(orden => orden.digital.ticket)
  const abonos = propias.reduce((total, ticket) => total + M.cents(ticket.puntosAcreditados), 0)
  const canjes = propias.reduce((total, ticket) => total + M.cents(ticket.puntosCanjeados ??
    (M.isPointsPayment(ticket.orden.formaPago) ? ticket.orden.importeTotal : 0)), 0)
  // Se cuenta el día de la compra elegible, también en pedidos de alimentos.
  const actual = semestre(horaLocal())
  const visitas = new Set(propias.filter(ticket => ticket.orden.estado === 'pagada' && M.cents(ticket.puntosAcreditados) > 0)
    .map(ticket => ticket.orden.fechaVenta.slice(0, 10)).filter(fecha => semestre(fecha) === actual)).size
  const indice = CLUB_LEVELS.findLastIndex(nivel => visitas >= nivel.minVisits)
  const nivel = CLUB_LEVELS[indice]!
  const siguiente = CLUB_LEVELS[indice + 1]
  return {
    socioId: socio.socioId, usuarioCc: socio.usuarioCc, numeroTarjeta: socio.numeroTarjeta ?? `1000${String(socio.socioId).padStart(12, '0')}`,
    nombre: socio.nombre, apellidos: socio.apellidos, correo: socio.correo,
    puntosAcumulados: Math.max(0, Math.floor((abonos - canjes) / 100)), puntosVencenFecha: `${new Date().getFullYear() + 1}-12-31`,
    visitasSemestreActual: visitas, siguienteNivel: siguiente?.name ?? null, metaVisitas: siguiente?.minVisits ?? null,
    nivelId: indice + 1, nombreNivel: nivel.name, porcentajeAcumulacionPuntos: nivel.pointsPercent
  }
}

/* Cuenta */

function emitir(socio: Socio): D.RespuestaLogin {
  return { accessToken: `simulado.${socio.socioId}.${hex(8)}`, expiraUtc: new Date(Date.now() + 8 * 3600_000).toISOString() }
}

function socioDe(token: string | null): Socio | undefined {
  const id = Number(token?.match(/^simulado\.(\d+)\./)?.[1])
  return db.socios.find(socio => socio.socioId === id)
}

/** Igual que `AutenticarAsync`: el código correcto se marca como usado aunque el correo no tenga cuenta. */
function canjear(correo: string, codigo: unknown): boolean {
  const vigente = codigos.get(correo)
  if (!vigente || vigente.hasta < Date.now() || vigente.codigo !== texto(codigo)) return false
  codigos.delete(correo)
  return true
}

function acceso(body: Record<string, unknown>, alta: boolean): Reply {
  const correo = correoNormal(body.correo)
  if (alta) {
    const fecha = typeof body.fechaNacimiento === 'string' ? body.fechaNacimiento : null
    if (fecha && fecha > horaLocal().slice(0, 10)) return problem(400, 'Datos no válidos.', { FechaNacimiento: ['La fecha no puede ser futura.'] })
    if (db.socios.some(socio => socio.correo === correo)) return problem(409, 'El correo ya tiene una cuenta Club.')
    if (db.socios.some(socio => socio.usuarioCc === texto(body.usuarioCc))) return problem(409, 'El identificador Club ya existe.')
  }
  if (!canjear(correo, body.codigo)) return problem(401, 'Credenciales inválidas.')
  let socio = db.socios.find(item => item.correo === correo)
  if (alta) {
    socio = {
      socioId: db.socios.reduce((max, item) => Math.max(max, item.socioId), 0) + 1, correo, usuarioCc: texto(body.usuarioCc),
      nombre: texto(body.nombre), apellidos: texto(body.apellidos), fechaNacimiento: typeof body.fechaNacimiento === 'string' ? body.fechaNacimiento : null,
      genero: typeof body.genero === 'string' ? body.genero : null, codigoPostal: typeof body.codigoPostal === 'string' ? body.codigoPostal : null,
      telefono: typeof body.telefono === 'string' ? body.telefono : null
    }
    db.socios.push(socio)
    guardar()
  }
  return socio ? ok(emitir(socio)) : problem(401, 'Credenciales inválidas.')
}

/** Comprueba el código sin usarlo (`POST /auth/codigo/verificar`); un código incorrecto cuenta como intento. */
function verificar(body: Record<string, unknown>): Reply {
  const correo = correoNormal(body.correo)
  const vigente = codigos.get(correo)
  if (!vigente || vigente.hasta < Date.now() || (vigente.intentos ?? 0) >= 3) return problem(401, 'Código inválido o vencido.')
  if (vigente.codigo !== texto(body.codigo)) {
    vigente.intentos = (vigente.intentos ?? 0) + 1
    return problem(401, 'Código inválido o vencido.')
  }
  vigente.hasta = Math.max(vigente.hasta, Date.now() + OTP_MS)
  return ok({ valido: true, tieneCuenta: db.socios.some(socio => socio.correo === correo) })
}

/**
 * Vincular tarjeta física (endpoint propuesto al backend, `POST /auth/vincular`). En el simulador toda tarjeta de 16 dígitos
 * existe y queda ligada al correo; si el correo ya tiene cuenta o la tarjeta ya está ligada, se rechaza como haría la API.
 */
function vincular(body: Record<string, unknown>): Reply {
  const correo = correoNormal(body.correo)
  const tarjeta = typeof body.numeroTarjeta === 'string' ? body.numeroTarjeta.replace(/\D/g, '') : ''
  if (!/^\d{16}$/.test(tarjeta)) return problem(400, 'Datos no válidos.', { NumeroTarjeta: ['El número de tarjeta tiene 16 dígitos.'] })
  if (db.socios.some(socio => socio.correo === correo)) return problem(409, 'El correo ya tiene una cuenta Club.')
  if (db.socios.some(socio => socio.numeroTarjeta === tarjeta)) return problem(409, 'Esa tarjeta ya está vinculada a otra cuenta.')
  if (!canjear(correo, body.codigo)) return problem(401, 'Credenciales inválidas.')
  const socio: Socio = {
    socioId: db.socios.reduce((max, item) => Math.max(max, item.socioId), 0) + 1, correo, usuarioCc: `${correo.split('@')[0]}${tarjeta.slice(-4)}`,
    nombre: texto(body.nombre), apellidos: texto(body.apellidos), fechaNacimiento: typeof body.fechaNacimiento === 'string' ? body.fechaNacimiento : null,
    numeroTarjeta: tarjeta
  }
  db.socios.push(socio)
  guardar()
  return ok(emitir(socio))
}

/* Compra */

function checkout(body: D.Checkout, socio: Socio | undefined): Reply {
  if (body.pago?.aceptaTerminos !== true)
    return problem(400, 'Acepta los términos para continuar.', { AceptaTerminos: ['Acepta los términos para continuar.'] })
  const boletos: D.BoletoTicket[] = []
  let cargo = 0
  let extra = 0
  if (body.funcionId != null) {
    const f = funciones().get(body.funcionId)
    if (!f) return problem(409, 'La función o tarifa ya no está disponible.')
    const permiso = body.tokenReserva ? credenciales.get(body.tokenReserva) : undefined
    if (!permiso || permiso.hasta < Date.now()) return problem(403, 'La credencial de reserva es inválida o ya expiró.')
    const sala = mapa(f)
    for (const boleto of body.asientos) {
      const apartado = apartados.get(boleto.asientoId)
      if (!apartado || apartado.conexion !== permiso.conexion || apartado.hasta < Date.now())
        return problem(409, 'Uno o más asientos carecen de una reserva vigente de esta sesión.')
      const asiento = sala.asientos.find(item => item.asientoId === boleto.asientoId)!
      const tarifa = M.fareFor(sala, boleto.asientoId, String(boleto.tipoBoletoId))
      if (!tarifa) return problem(409, 'La función o tarifa ya no está disponible.')
      cargo += M.cents(tarifa.cargo)
      extra += M.cents(sala.cargoExtra ?? 0)
      boletos.push({
        nombreComercial: nombreComplejo(f.sala.complejoId), titulo: f.pelicula.titulo, horario: `${f.fecha} ${f.horaInicio.slice(0, 5)}`,
        nombreSala: f.sala.nombreSala, funcionId: f.funcionId, asientoId: asiento.asientoId, fila: asiento.fila, columna: asiento.columna,
        numero: asiento.numero, tipoBoleto: tarifa.nombre, precioUnitario: tarifa.precio,
        cargoExtra: sala.cargoExtra ?? 0, conceptoExtra: sala.conceptoExtra ?? null
      })
    }
  }
  const catalogo = DULCERIA.flatMap(categoria => [...categoria.productos, ...categoria.combos])
  const productos: D.ProductoTicket[] = []
  for (const linea of body.productos) {
    const dto = catalogo.find(item => item.productoId === linea.productoId)
    if (!dto) return problem(409, 'Producto no disponible.')
    const opciones = linea.opciones ?? []
    const nombres = dto.reglas.flatMap(item => item.opciones).filter(item => opciones.includes(item.opcionId)).map(item => item.nombre)
    productos.push({ productoId: dto.productoId, nombreProducto: dto.nombreProducto, cantidad: linea.cantidad, precioUnitario: M.unitPriceCents(dto, opciones) / 100, opciones: nombres })
  }
  const subtotalBoletos = boletos.reduce((total, item) => total + M.cents(item.precioUnitario), 0)
  const subtotalDulceria = productos.reduce((total, item) => total + M.cents(item.precioUnitario) * item.cantidad, 0)
  const total = subtotalBoletos + subtotalDulceria + cargo + extra
  if (body.pago.totalEsperado !== undefined && M.cents(body.pago.totalEsperado) !== total)
    return problem(409, 'El precio cambió. Revisa las tarifas y la dulcería antes de confirmar.')
  // Como `ServicioOrdenes`: pagar con puntos cubre el total. Con otra forma de pago, los puntos pueden pagar boletos
  // completos (cada uno con sus lentes) y una parte de los alimentos; se abona un porcentaje de lo pagado con dinero.
  const club = socio ? perfil(socio) : null
  const canje = M.isPointsPayment(body.pago.formaPago)
  if (canje && (!club || club.puntosAcumulados * 100 < total)) return problem(409, 'El saldo vigente de Club no cubre el total de la compra.')
  const asientosConPuntos = [...new Set(body.pago.puntosAsientos ?? [])]
  const dulceriaConPuntos = M.cents(body.pago.puntosDulceria ?? 0)
  let parcial = 0
  if (!canje && (asientosConPuntos.length || dulceriaConPuntos)) {
    if (!club) return problem(409, 'Inicia sesión con tu cuenta Club para pagar con puntos.')
    if (asientosConPuntos.some(id => !boletos.some(boleto => boleto.asientoId === id)))
      return problem(409, 'Solo puedes pagar con puntos los boletos de esta compra.')
    if (dulceriaConPuntos < 0 || dulceriaConPuntos > subtotalDulceria) return problem(409, 'Los puntos para alimentos no pueden superar su importe.')
    parcial = boletos.filter(boleto => asientosConPuntos.includes(boleto.asientoId))
      .reduce((sum, boleto) => sum + M.cents(boleto.precioUnitario) + M.cents(boleto.cargoExtra ?? 0), 0) + dulceriaConPuntos
    if (club.puntosAcumulados * 100 < parcial) return problem(409, 'El saldo vigente de Club no cubre los puntos elegidos.')
  }
  const abono = club && !canje ? Math.round(Math.max(0, subtotalBoletos + subtotalDulceria + extra - parcial) * club.porcentajeAcumulacionPuntos / 100) : 0
  const formaPago = canje || (parcial > 0 && parcial >= total) ? 'Puntos' : body.pago.formaPago

  const folio = `WEB-${hex(20)}`
  // Mismo formato que `GeneradorQr` del backend: folio y firma (16 bytes en base64url). Se guarda con la orden: no cambia.
  const firma = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  const qrPayload = `Q2.${folio}.${firma}`
  const digital: D.TicketDigital = {
    folio, qrPayload, validacionQr: qrPayload,
    ticket: {
      orden: { folio, estado: 'pagada', fechaVenta: horaLocal(), formaPago, cargoServicio: cargo / 100, importeTotal: total / 100, cargoExtraTotal: extra / 100 },
      subtotalBoletos: subtotalBoletos / 100, subtotalDulceria: subtotalDulceria / 100,
      puntosAcreditados: abono / 100, puntosCanjeados: (canje ? total : parcial) / 100, boletos, productos
    }
  }
  db.ordenes.unshift({ folio, socioId: socio?.socioId ?? null, asientos: boletos.map(item => item.asientoId), digital })
  guardar()
  for (const boleto of boletos) {
    vendidos.add(boleto.asientoId)
    apartados.delete(boleto.asientoId)
    publicar(boleto.funcionId, boleto.asientoId)
  }
  return ok(digital)
}

/* Rutas */

export function atender({ method, path, query, body, token }: Request): Reply {
  const socio = socioDe(token)
  const datos = (body ?? {}) as Record<string, unknown>
  const param = (name: string) => query.get(name) ? Number(query.get(name)) : null
  let match: RegExpMatchArray | null

  if (method === 'GET') {
    if (path === '/ciudades') return ok(CIUDADES)
    if (path === '/complejos') return ok(COMPLEJOS)
    if (path === '/cartelera') return ok(cartelera(param('complejoId'), query.get('fecha')))
    // Próximos estrenos: las del simulador que se estrenan en días posteriores. Sin anuncios en el carrusel.
    if (path === '/peliculas/proximamente') return ok(proximamente())
    if (path === '/contenido/banners') return ok([])
    if (path === '/contenido/promociones') return ok(promociones(query.getAll('complejoId').map(Number)))
    if ((match = path.match(/^\/peliculas\/(\d+)$/))) {
      const peli = PELICULAS.find(item => item.peliculaId === Number(match![1]))
      return peli ? ok(detalle(peli)) : problem(404, 'Película no encontrada.')
    }
    if ((match = path.match(/^\/funciones\/(\d+)\/asientos$/))) {
      const f = funciones().get(Number(match[1]))
      return f ? ok(mapa(f)) : problem(404, 'Función no encontrada.')
    }
    if (path === '/dulceria') return ok(DULCERIA)
    if (path === '/club/perfil') return socio ? ok(perfil(socio)) : problem(401, 'Inicia sesión.')
    if (path === '/ordenes') return socio ? ok(db.ordenes.filter(orden => orden.socioId === socio.socioId).map(orden => orden.folio)) : problem(401, 'Inicia sesión.')
    if ((match = path.match(/^\/ordenes\/([A-Z0-9-]+)$/))) {
      const orden = db.ordenes.find(item => item.folio === match![1])
      return orden && (orden.socioId === null || orden.socioId === socio?.socioId) ? ok(orden.digital) : problem(404, 'Orden no encontrada.')
    }
  }

  if (method === 'POST') {
    if (path === '/auth/codigo') {
      const correo = correoNormal(datos.correo)
      const previo = codigos.get(correo)
      if (previo && Date.now() - previo.pedido < 60_000) return problem(429, 'Espera un minuto antes de solicitar otro código.')
      const codigo = String(Math.floor(100000 + Math.random() * 900000))
      codigos.set(correo, { codigo, hasta: Date.now() + OTP_MS, pedido: Date.now() })
      // La API real responde 202 sin cuerpo y envía el código por correo.
      return ok({ codigoDesarrollo: codigo }, 202)
    }
    if (path === '/auth/codigo/verificar') return verificar(datos)
    if (path === '/auth/login') return acceso(datos, false)
    if (path === '/auth/registro') return acceso(datos, true)
    if (path === '/auth/vincular') return vincular(datos)
    if (path === '/ordenes/checkout') return checkout(body as D.Checkout, socio)
  }

  return problem(404, 'Recurso no encontrado.')
}
