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
import { errorTarjeta, evaluar, type Contexto, type FolioMock, type Regla, type Resultado } from './promociones'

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
/** `huellaTarjeta`: la tarjeta Mastercard de una promoción (para su cupo); nunca el número. */
interface Orden { folio: string; socioId: number | null; asientos: number[]; digital: D.TicketDigital; huellaTarjeta?: string | null }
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

/*
 * Promociones del simulador con las reglas del contrato v1. `complejos` vacío: toda la cadena. Una sin beneficio o
 * `enLinea: false` es solo informativa (taquilla).
 */
type ReglaMock = Regla & { complejos: number[]; enLinea: boolean; desde: number; hasta: number | null }
const regla = (r: Partial<ReglaMock> & Pick<Regla, 'promocionId' | 'nombre' | 'tipo' | 'beneficio'>): ReglaMock => ({
  descripcion: '', restricciones: '', nivelNombre: null, nivelVisitasMin: null, aplicaA: 'boletos', valor: null, productoRegaloId: null,
  productoRegaloNombre: null, dias: null, tiposSala: null, formatos: [], horaMin: null, horaMax: null, boletosMin: null, boletosMax: null, cupo: null,
  periodoCupo: null, acumulable: false, requiereFolio: false, mastercard: false, complejos: [], enLinea: true, desde: 0, hasta: 30, ...r
})
const REGLAS: ReglaMock[] = [
  regla({ promocionId: 1, nombre: '2x1 en salas tradicionales', tipo: '2x1', beneficio: '2x1', tiposSala: ['Tradicional'], boletosMin: 2, boletosMax: 4,
    descripcion: 'Dos boletos al precio de uno en salas tradicionales.', restricciones: 'Hasta 4 boletos (2 pares) por compra. No es acumulable.' }),
  regla({ promocionId: 2, nombre: 'Combo socio Fan', tipo: 'combo', beneficio: 'porcentaje', valor: 20, aplicaA: 'dulceria', acumulable: true,
    nivelNombre: 'Fan', nivelVisitasMin: 0, complejos: [1], hasta: null, descripcion: '20 % de descuento en alimentos para socios Club.',
    restricciones: 'Solo en Xalapa Centro.' }),
  regla({ promocionId: 3, nombre: 'Boleto a $49 para Fanáticos', tipo: 'beneficio_nivel', beneficio: 'precio_fijo', valor: 4900,
    nivelNombre: 'Fanático', nivelVisitasMin: 12, cupo: 2, periodoCupo: 'semana', descripcion: 'Hasta dos boletos por semana a $49.' }),
  regla({ promocionId: 4, nombre: 'Cupón 30 % en boletos', tipo: 'descuento', beneficio: 'porcentaje', valor: 30, requiereFolio: true, acumulable: true,
    descripcion: 'Con el folio CINE30.', restricciones: 'Un folio por compra.' }),
  regla({ promocionId: 5, nombre: 'Mastercard 2x1', tipo: '2x1', beneficio: '2x1', mastercard: true, cupo: 2, periodoCupo: 'semana', boletosMin: 2,
    descripcion: 'Dos boletos al precio de uno pagando con Mastercard.', restricciones: 'Hasta dos usos por tarjeta a la semana.' }),
  regla({ promocionId: 6, nombre: '$20 menos en dulcería', tipo: 'descuento', beneficio: 'monto_fijo', valor: 2000, aplicaA: 'dulceria', acumulable: true,
    cupo: 1, periodoCupo: 'dia', descripcion: '$20 de descuento en un producto, una vez al día por socio.' }),
  regla({ promocionId: 7, nombre: '2x1 los martes en taquilla', tipo: '2x1', beneficio: null, enLinea: false, dias: [2],
    descripcion: 'Dos boletos al precio de uno.', restricciones: 'Válida solo en taquilla.' })
]
/** Folios de las promociones (los da de alta gestión): uno para el cupón y el de la promoción Mastercard. */
const FOLIOS: (FolioMock & { usosMax: number | null })[] = [
  { folioId: 1, codigo: 'CINE30', promocionId: 4, tipoFolio: 'Promocional', tipoUso: 'boletos', usosRestantes: null, usosMax: null },
  { folioId: 2, codigo: 'MC-2X1', promocionId: 5, tipoFolio: 'Mastercard2x1', tipoUso: 'boletos', usosRestantes: null, usosMax: null }
]
/** Tarjetas Mastercard validadas: credencial → terminación y huella. El número nunca se guarda. */
const tarjetas = new Map<string, { ultimos4: string; huella: string }>()

const vigentes = (fecha: string) => REGLAS.filter(r => {
  const hoy = dateInZone(new Date())
  return addDays(hoy, r.desde) <= fecha && (r.hasta === null || addDays(hoy, r.hasta) >= fecha)
})

/** Como `GET /contenido/promociones`: las generales y las de los complejos indicados (sin complejos, solo las generales). */
function promociones(complejos: number[]): D.PromocionDto[] {
  const hoy = dateInZone(new Date())
  return vigentes(hoy).filter(r => !r.complejos.length || r.complejos.some(id => complejos.includes(id))).map(r => ({
    promocionId: r.promocionId, nombrePromocion: r.nombre, tipoPromocion: r.tipo, descripcion: r.descripcion, restricciones: r.restricciones,
    fechaInicioVigencia: addDays(hoy, r.desde), fechaFinVigencia: r.hasta === null ? null : addDays(hoy, r.hasta), nivelClub: r.nivelNombre,
    aplicaTodos: !r.complejos.length, aplicaEnLinea: r.enLinea && r.beneficio !== null, requiereFolio: r.requiereFolio
  }))
}

/** Inicio del periodo del cupo (fecha local AAAA-MM-DD). */
function inicioPeriodo(periodo: Regla['periodoCupo'], hoy: string, r: ReglaMock): string {
  const [y, m] = [Number(hoy.slice(0, 4)), Number(hoy.slice(5, 7))]
  if (periodo === 'dia') return hoy
  if (periodo === 'semana') return addDays(hoy, -((new Date(`${hoy}T12:00:00Z`).getUTCDay() + 6) % 7))
  if (periodo === 'mes') return hoy.slice(0, 8) + '01'
  if (periodo === 'semestre') return `${y}-${m <= 6 ? '01' : '07'}-01`
  return addDays(dateInZone(new Date()), r.desde)
}

/** Usos del cupo: ventas del socio o, en las de Mastercard, de la tarjeta. */
function usos(reglas: ReglaMock[], socio: Socio | undefined, huella: string | null): Map<number, number> {
  const hoy = horaLocal().slice(0, 10)
  const mapa = new Map<number, number>()
  for (const r of reglas) {
    if (r.cupo === null) continue
    const desde = inicioPeriodo(r.periodoCupo, hoy, r)
    const total = db.ordenes.filter(orden => (r.mastercard && huella ? orden.huellaTarjeta === huella : socio && orden.socioId === socio.socioId)
      && orden.digital.ticket.orden.fechaVenta.slice(0, 10) >= desde)
      .reduce((sum, orden) => sum + (orden.digital.ticket.promociones ?? []).filter(p => p.promocionId === r.promocionId).reduce((n, p) => n + p.cantidad, 0), 0)
    mapa.set(r.promocionId, total)
  }
  return mapa
}

interface EntradaPromociones { funcionId: number | null; complejoId: number | null; asientos: D.BoletoCompra[]; productos: D.ProductoCompra[];
  promociones: D.PromocionElegida[]; folios: string[]; tarjeta: { ultimos4: string; huella: string } | null }

/** Lo mismo que `PromocionesCompra`: contexto, precios de lista, reglas, cupos y folios, y el motor. */
function evaluarCompra(e: EntradaPromociones, socio: Socio | undefined): Resultado | string {
  let contexto: Contexto
  let complejoId: number
  const boletos: { asientoId: number; precio: number }[] = []
  const club = socio ? perfil(socio) : null
  const nivel = club ? CLUB_LEVELS[club.nivelId - 1]?.minVisits ?? 0 : null
  if (e.funcionId !== null) {
    const f = funciones().get(e.funcionId)
    if (!f) return 'La función o el complejo ya no están disponibles.'
    complejoId = f.sala.complejoId
    contexto = { fecha: f.fecha, hora: f.horaInicio.slice(0, 5), tipoSala: f.sala.tipoSala, formato: f.sala.formato, socioId: socio?.socioId ?? null, socioVisitasMin: nivel }
    const sala = mapa(f)
    for (const b of e.asientos) {
      const tarifa = M.fareFor(sala, b.asientoId, String(b.tipoBoletoId))
      if (!tarifa) return 'Función o tarifa de boleto no disponible.'
      boletos.push({ asientoId: b.asientoId, precio: M.cents(tarifa.precio) })
    }
  } else {
    if (e.complejoId === null) return 'Indica la función o el complejo.'
    complejoId = e.complejoId
    const ahora = horaLocal()
    contexto = { fecha: ahora.slice(0, 10), hora: ahora.slice(11, 16), tipoSala: null, formato: null, socioId: socio?.socioId ?? null, socioVisitasMin: nivel }
  }
  const catalogo = DULCERIA.flatMap(categoria => [...categoria.productos, ...categoria.combos])
  const piezas: { productoId: number; precio: number }[] = []
  for (const linea of e.productos) {
    const dto = catalogo.find(item => item.productoId === linea.productoId)
    if (!dto) return 'Producto no disponible.'
    const precio = M.unitPriceCents(dto, linea.opciones ?? [])
    for (let i = 0; i < linea.cantidad; i++) piezas.push({ productoId: dto.productoId, precio })
  }
  const reglas = vigentes(contexto.fecha).filter(r => r.enLinea && (!r.complejos.length || r.complejos.includes(complejoId)))
  const codigos = [...new Set(e.folios.map(f => f.trim().toUpperCase()).filter(Boolean))]
  const folios = FOLIOS.filter(f => (codigos.includes(f.codigo) && f.tipoFolio !== 'Mastercard2x1') ||
    (f.tipoFolio === 'Mastercard2x1' && reglas.some(r => r.mastercard && r.promocionId === f.promocionId)))
  return evaluar(reglas, contexto, boletos, piezas, e.promociones, usos(reglas, socio, e.tarjeta?.huella ?? null), folios, e.tarjeta !== null)
}

/** `POST /ordenes/promociones`. */
function cotizarPromociones(body: D.SolicitudPromociones, socio: Socio | undefined): Reply {
  const tarjeta = body.tarjetaPromocion ? tarjetas.get(body.tarjetaPromocion) ?? null : null
  const resultado = evaluarCompra({ funcionId: body.funcionId, complejoId: body.complejoId, asientos: body.asientos, productos: body.productos,
    promociones: body.promociones, folios: body.folios, tarjeta }, socio)
  if (typeof resultado === 'string') return problem(409, resultado)
  const codigos = [...new Set(body.folios.map(f => f.trim().toUpperCase()).filter(Boolean))]
  return ok({
    promociones: resultado.promociones,
    descuento: resultado.descuento / 100,
    descuentoDulceria: resultado.descuentoDulceria / 100,
    descuentoAsientos: [...resultado.descuentoAsientos].filter(([, d]) => d > 0).map(([asientoId, d]) => ({ asientoId, descuento: d / 100 })),
    incompatibles: resultado.incompatibles,
    folios: codigos.map(codigo => {
      const folio = FOLIOS.find(f => f.codigo === codigo && f.tipoFolio !== 'Mastercard2x1')
      if (!folio) return { codigo, valido: false, motivo: 'El folio no existe, ya se usó o venció.', promocionId: null }
      return resultado.promociones.some(p => p.promocionId === folio.promocionId)
        ? { codigo, valido: true, motivo: null, promocionId: folio.promocionId }
        : { codigo, valido: false, motivo: 'El folio es de una promoción que no aplica a esta compra.', promocionId: folio.promocionId }
    }),
    tarjeta: tarjeta?.ultimos4 ?? null
  } satisfies D.CotizacionPromociones)
}

/** `POST /ordenes/tarjeta-promocion`: valida todos los dígitos y entrega una credencial; el número no se guarda. */
function validarTarjeta(body: Record<string, unknown>): Reply {
  const numero = typeof body.numero === 'string' ? body.numero.replace(/[\s-]/g, '') : ''
  const error = errorTarjeta(numero)
  if (error) return problem(400, 'Datos no válidos.', { numero: [error] })
  // Huella de simulación (el backend usa HMAC-SHA256 con una clave del servidor).
  let h = 0
  for (const c of `cinepolis:${numero}`) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0
  const credencial = `tarjeta.${hex(16)}`
  tarjetas.set(credencial, { ultimos4: numero.slice(-4), huella: (h >>> 0).toString(16) })
  return ok({ credencial, ultimos4: numero.slice(-4), marca: 'Mastercard' } satisfies D.TarjetaValidada)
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
  const hoy = horaLocal().slice(0, 10)
  const actual = semestre(hoy)
  const visitas = new Set(propias.filter(ticket => ticket.orden.estado === 'pagada' && M.cents(ticket.puntosAcreditados) > 0)
    .map(ticket => (ticket.boletos[0]?.horario ?? ticket.orden.fechaVenta).slice(0, 10))
    .filter(fecha => fecha <= hoy && semestre(fecha) === actual)).size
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
  const servicioPorAsiento = new Map<number, number>()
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
      const servicio = M.cents(tarifa.cargo)
      cargo += servicio
      servicioPorAsiento.set(asiento.asientoId, servicio)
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
  // Como `PromocionesCompra`: se vuelven a evaluar y cada promoción elegida debe aplicar completa.
  const elegidas = (body.promociones ?? []).filter(item => item.cantidad > 0)
  let promocion: Resultado | null = null
  let tarjeta: { ultimos4: string; huella: string } | null = null
  if (elegidas.length) {
    if (body.tarjetaPromocion) {
      tarjeta = tarjetas.get(body.tarjetaPromocion) ?? null
      if (!tarjeta) return problem(409, 'Vuelve a validar tu tarjeta Mastercard: la validación venció.')
    }
    const resultado = evaluarCompra({ funcionId: body.funcionId, complejoId: body.complejoId ?? null, asientos: body.asientos, productos: body.productos,
      promociones: elegidas, folios: body.folios ?? [], tarjeta }, socio)
    if (typeof resultado === 'string') return problem(409, resultado)
    for (const elegida of elegidas) {
      const item = resultado.promociones.find(p => p.promocionId === elegida.promocionId)
      if (!item) return problem(409, 'Una de las promociones elegidas ya no está disponible.')
      if (item.estado !== 'aplicada' || item.cantidad !== elegida.cantidad)
        return problem(409, `La promoción «${item.nombre}» ya no aplica como la elegiste. ${item.motivo ?? ''}`.trim())
    }
    promocion = resultado
  }
  const descuento = promocion?.descuento ?? 0
  const total = subtotalBoletos + subtotalDulceria + cargo + extra - descuento
  if (body.pago.totalEsperado !== undefined && M.cents(body.pago.totalEsperado) !== total)
    return problem(409, 'El precio cambió. Revisa las tarifas y la dulcería antes de confirmar.')
  // El canje parcial cubre boletos con sus cargos y el importe elegido de alimentos.
  const club = socio ? perfil(socio) : null
  const canje = M.isPointsPayment(body.pago.formaPago)
  const tarjetaPago = body.pago.tarjetaPagoUltimos4
  if (tarjetaPago && !/^\d{4}$/.test(tarjetaPago)) return problem(400, 'Escribe los últimos cuatro dígitos de la tarjeta.')
  if (!canje && tarjeta && tarjetaPago && tarjetaPago !== tarjeta.ultimos4) return problem(409, 'Usa la tarjeta Mastercard que validaste para esta promoción.')
  if (canje && (!club || club.puntosAcumulados * 100 < total)) return problem(409, 'El saldo vigente de Club no cubre el total de la compra.')
  const asientosConPuntos = [...new Set(body.pago.puntosAsientos ?? [])]
  const dulceriaConPuntos = M.cents(body.pago.puntosDulceria ?? 0)
  let parcial = 0
  let servicioCubierto = 0
  if (!canje && (asientosConPuntos.length || dulceriaConPuntos)) {
    if (!club) return problem(409, 'Inicia sesión con tu cuenta Club para pagar con puntos.')
    if (asientosConPuntos.some(id => !boletos.some(boleto => boleto.asientoId === id)))
      return problem(409, 'Solo puedes pagar con puntos los boletos de esta compra.')
    const porAsiento = promocion?.descuentoAsientos ?? new Map<number, number>()
    if (dulceriaConPuntos < 0 || dulceriaConPuntos > subtotalDulceria - (promocion?.descuentoDulceria ?? 0))
      return problem(409, 'Los puntos para alimentos no pueden superar su importe.')
    servicioCubierto = asientosConPuntos.reduce((sum, id) => sum + (servicioPorAsiento.get(id) ?? 0), 0)
    parcial = boletos.filter(boleto => asientosConPuntos.includes(boleto.asientoId))
      .reduce((sum, boleto) => sum + Math.max(0, M.cents(boleto.precioUnitario) - (porAsiento.get(boleto.asientoId) ?? 0)) + M.cents(boleto.cargoExtra ?? 0), 0)
      + servicioCubierto + dulceriaConPuntos
    if (club.puntosAcumulados * 100 < parcial) return problem(409, 'El saldo vigente de Club no cubre los puntos elegidos.')
  }
  const abono = club && !canje ? Math.round(Math.max(0, subtotalBoletos + subtotalDulceria + extra - descuento - parcial + servicioCubierto) * club.porcentajeAcumulacionPuntos / 100) : 0
  const formaPago = canje || (parcial > 0 && parcial >= total) ? 'Puntos' : body.pago.formaPago

  const folio = `WEB-${hex(20)}`
  // Mismo formato que `GeneradorQr` del backend: folio y firma (16 bytes en base64url). Se guarda con la orden: no cambia.
  const firma = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  const qrPayload = `Q2.${folio}.${firma}`
  const digital: D.TicketDigital = {
    folio, qrPayload, validacionQr: qrPayload,
    ticket: {
      orden: { folio, estado: 'pagada', fechaVenta: horaLocal(), formaPago, cargoServicio: cargo / 100, importeTotal: total / 100, cargoExtraTotal: extra / 100,
        descuentoTotal: descuento / 100 },
      subtotalBoletos: subtotalBoletos / 100, subtotalDulceria: subtotalDulceria / 100,
      puntosAcreditados: abono / 100, puntosCanjeados: (canje ? total : parcial) / 100, boletos, productos,
      promociones: (promocion?.promociones ?? []).filter(p => p.estado === 'aplicada')
        .map(p => ({ promocionId: p.promocionId, nombre: p.nombre, cantidad: p.cantidad, descuento: p.descuento }))
    }
  }
  const conTarjeta = promocion?.promociones.some(p => p.estado === 'aplicada' && p.requiereTarjeta) ?? false
  db.ordenes.unshift({ folio, socioId: socio?.socioId ?? null, asientos: boletos.map(item => item.asientoId), digital,
    huellaTarjeta: conTarjeta ? tarjeta?.huella ?? null : null })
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
    if (path === '/ordenes/promociones') return cotizarPromociones(body as D.SolicitudPromociones, socio)
    if (path === '/ordenes/tarjeta-promocion') return validarTarjeta(datos)
  }

  return problem(404, 'Recurso no encontrado.')
}
