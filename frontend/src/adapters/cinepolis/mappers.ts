/**
 * Conversión de los DTO de la API del equipo al modelo del frontend (`domain/models`).
 * Funciones puras: no hacen peticiones ni guardan estado.
 */
import type {
  Banner, ClubMembership, Complex, ComplexFormat, Labeled, Movie, MovieStage, Product, Promotion, Purchase, PurchaseStatus, QuotePromotion, Screening, SeatCell, SeatLayout, SeatStatus, TicketPrice
} from '@/domain/models'
import { DEFAULT_TIME_ZONE, addDays, zonedInstant } from '@/shared/lib/datetime'
import { hashHue, normalizeText } from '@/shared/lib/text'
import type * as D from './dto'

export const cents = (pesos: number) => Math.round(pesos * 100)

/* Ubicaciones */

/** La base guarda los nombres sin acentos; se corrigen al mostrarlos. */
const ACCENTS: Record<string, string> = {
  americas: 'Américas', minatitlan: 'Minatitlán', martinez: 'Martínez', rio: 'Río'
}

/**
 * Nombre para mostrar, como en el sitio oficial: sin la marca «Cinepolis», con acentos y sin «VIP»,
 * que se muestra como distintivo aparte (`ComplexName`). «Cinepolis VIP Las Americas Xalapa» → «Las Américas Xalapa».
 */
export function complexDisplayName(raw: string): string {
  return raw.trim()
    .replace(/^cin[eé]polis\s+/i, '')
    .replace(/\bvip\b\s*/i, '')
    .split(/\s+/)
    .map(word => ACCENTS[word.toLowerCase()] ?? word)
    .join(' ')
}

export function toComplex(dto: D.ComplejoDto, cityName: string): Complex {
  return {
    id: String(dto.complejoId),
    slug: dto.slug,
    name: complexDisplayName(dto.nombreComercial),
    city: cityName,
    kind: dto.tipoComplejo.trim().toUpperCase() === 'VIP' ? 'vip' : 'traditional',
    address: dto.direccion,
    timeZone: DEFAULT_TIME_ZONE,
    formats: []
  }
}

/* Películas */

const slugify = (text: string) => normalizeText(text).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

/** El frontend navega por slug; la API busca por id. El slug lleva el id al inicio: `1023-atrapelo-quien-pueda`. */
export const movieSlug = (id: number, title: string) => `${id}-${slugify(title)}`
export function movieIdFromSlug(slug: string): number | null {
  const match = /^(\d+)/.exec(slug)
  return match ? Number(match[1]) : null
}

const SPECIAL = new Set(['evento', 'contenido alternativo', 'festival'])

export function stageOf(categoria: string, presale: boolean): MovieStage {
  const value = normalizeText(categoria)
  if (value === 'preventa' || presale) return 'presale'
  if (value === 'estreno') return 'premiere'
  return 'now-showing'
}

const RATINGS: Record<string, string> = {
  AA: 'Para todo público, especialmente niños',
  A: 'Para todo público',
  B: 'Adolescentes de 12 años en adelante',
  B15: 'No recomendada para menores de 15 años',
  C: 'Solo adultos de 18 años en adelante',
  D: 'Solo adultos, contenido extremo',
  // Valores por defecto mientras la película no tiene clasificación oficial (el sitio de Cinépolis muestra «TBC»).
  TBC: 'Clasificación por confirmar',
  'S/C': 'Sin clasificación'
}

interface MovieSource {
  peliculaId: number
  titulo: string
  clasificacion: string
  genero: string
  duracionMin: number
  posterUrl: string | null
  trailerUrl: string | null
  formatos: D.FormatoDto[]
  categoria?: string
  bannerUrl?: string | null
  sinopsis?: string
  directores?: readonly string[]
  reparto?: readonly string[]
}

/** Primera fecha programada: la API no publica la fecha de estreno. Vacía si la película aún no tiene funciones. */
function firstDate(formatos: D.FormatoDto[]): string {
  const dates = formatos.flatMap(formato => formato.horarios.map(horario => horario.fecha)).sort()
  return dates[0] ?? ''
}

export function toMovie(source: MovieSource): Movie {
  const categoria = source.categoria ?? ''
  const presale = source.formatos.some(formato => formato.horarios.some(horario => horario.funciones.some(funcion => funcion.esPreventa)))
  return {
    id: String(source.peliculaId),
    slug: movieSlug(source.peliculaId, source.titulo),
    title: source.titulo,
    synopsis: source.sinopsis ?? '',
    durationMinutes: source.duracionMin,
    rating: { code: source.clasificacion?.trim() || 'TBC', description: RATINGS[source.clasificacion?.trim()] ?? 'Clasificación por confirmar' },
    genres: source.genero.split(/[,/]/).map(genre => genre.trim()).filter(Boolean),
    isSpecialEvent: SPECIAL.has(normalizeText(categoria)),
    releaseDate: firstDate(source.formatos),
    stage: stageOf(categoria, presale),
    cast: [
      ...(source.directores ?? []).map(name => ({ name, role: 'director' as const })),
      ...(source.reparto ?? []).map(name => ({ name, role: 'actor' as const }))
    ],
    accent: `hsl(${hashHue(source.titulo)} 55% 38%)`,
    posterUrl: source.posterUrl,
    backdropUrl: source.bannerUrl ?? null,
    trailerUrl: source.trailerUrl,
    formats: formatsOf(source.formatos),
    languages: languagesOf(source.formatos)
  }
}

/** Idiomas de las funciones de una película, sin repetir. */
export function languagesOf(formatos: D.FormatoDto[]): Labeled[] {
  const seen = new Map<string, Labeled>()
  for (const formato of formatos) {
    for (const horario of formato.horarios) {
      for (const funcion of horario.funciones) {
        const name = funcion.idioma.trim()
        const code = LANGUAGE_CODES[normalizeText(name)] ?? slugify(name)
        if (code && !seen.has(code)) seen.set(code, { code, name })
      }
    }
  }
  return [...seen.values()]
}

/** Película del catálogo de próximos estrenos. Sin fecha de primera función, `releaseDate` queda vacío. */
export function toUpcomingMovie(dto: D.ProximoEstrenoDto): Movie {
  const movie = toMovie({ ...dto, formatos: [], categoria: dto.categoria })
  return {
    ...movie,
    isSpecialEvent: movie.isSpecialEvent || dto.esEspecial,
    releaseDate: dto.primeraFuncion ?? '',
    stage: dto.preventa ? 'presale' : 'coming-soon'
  }
}

/** Tipos de `promocion.tipo_promocion` como se muestran; un tipo nuevo se muestra con su nombre. */
const PROMOTION_TYPES: Record<string, string> = { '2x1': '2×1', combo: 'Combo', precio_especial: 'Precio especial', descuento: 'Descuento' }

const promotionTag = (type: string) => {
  const value = type.trim()
  return PROMOTION_TYPES[value.toLowerCase()] ?? (value.charAt(0).toLocaleUpperCase('es-MX') + value.slice(1)).replace(/_/g, ' ')
}

/**
 * Promoción de la base, para la página de promociones. `appliesOnline` es falso en las de taquilla; las que sí aplican
 * en línea se eligen al pagar (las evalúa `POST /ordenes/promociones`). Una API anterior no envía el dato: se toma como
 * solo informativa. `requiresClubAccount`: exclusiva de socios (por nivel o porque el catálogo lo indica).
 */
export function toPromotion(dto: D.PromocionDto): Promotion {
  const clubLevel = dto.nivelClub?.trim() || null
  return {
    id: String(dto.promocionId),
    title: dto.nombrePromocion.trim(),
    tag: promotionTag(dto.tipoPromocion),
    description: dto.descripcion?.trim() ?? '',
    conditions: dto.restricciones?.trim() ?? '',
    validFrom: dto.fechaInicioVigencia,
    validTo: dto.fechaFinVigencia,
    appliesOnline: dto.aplicaEnLinea ?? false,
    clubLevel,
    requiresCode: dto.requiereFolio ?? false,
    requiresClubAccount: dto.requiereCuentaClub ?? (clubLevel ? true : null),
    eligibility: null
  }
}

const PROMOTION_TARGETS: Record<string, QuotePromotion['appliesTo']> = { boletos: 'tickets', dulceria: 'food', ambos: 'both' }
const PROMOTION_STATUS: Record<D.PromocionEvaluada['estado'], QuotePromotion['status']> = {
  disponible: 'available', aplicada: 'applied', bloqueada: 'blocked'
}

/** Promoción evaluada para una compra (`POST /ordenes/promociones`). */
export function toQuotePromotion(dto: D.PromocionEvaluada): QuotePromotion {
  return {
    id: String(dto.promocionId),
    title: dto.nombre.trim(),
    tag: dto.beneficio === '2x1' ? '2×1' : promotionTag(dto.tipo),
    description: dto.descripcion?.trim() ?? '',
    conditions: dto.restricciones?.trim() ?? '',
    clubLevel: dto.nivelClub?.trim() || null,
    appliesTo: PROMOTION_TARGETS[dto.aplicaA] ?? 'tickets',
    seatsPerUse: dto.porUso,
    quantity: dto.cantidad,
    max: dto.maximo,
    available: dto.disponibles,
    status: PROMOTION_STATUS[dto.estado] ?? 'blocked',
    reason: dto.motivo,
    discountCents: cents(dto.descuento),
    seatIds: dto.asientos.map(String),
    requiresCode: dto.requiereFolio,
    requiresCard: dto.requiereTarjeta
  }
}

export function toBanner(dto: D.BannerDto): Banner {
  return { id: String(dto.bannerId), title: dto.titulo, imageUrl: dto.imagenUrl, href: dto.urlDestino }
}

/* Funciones */

/** Las horas llegan como `HH:mm:ss` en hora local del complejo. */
const hhmm = (time: string) => time.slice(0, 5)

const PROJECTIONS: Record<string, string> = { '2d': '2D', '3d': '3D' }
const ROOM_CODES: Record<string, string> = {
  'tradicional': 'traditional', 'vip': 'vip', 'imax': 'imax', 'macro xe': 'macro-xe', '4dx': '4dx', 'junior': 'junior'
}
const LANGUAGE_CODES: Record<string, string> = { 'espanol': 'es', 'subtitulada': 'sub', 'doblada': 'dub' }
/** La base guarda «MACRO XE» en mayúsculas; el sitio oficial lo escribe «Macro XE». */
const ROOM_NAMES: Record<string, string> = { 'macro xe': 'Macro XE' }
/** Orden de los tipos de sala al listarlos en un cine: las experiencias primero y la sala tradicional al final. */
const ROOM_ORDER = ['imax', 'macro-xe', '4dx', 'vip', 'junior', 'traditional']

/** Tipo de sala con el código de los filtros de la cartelera y el nombre para mostrar. */
export function roomTypeOf(tipoSala: string): ComplexFormat {
  const raw = tipoSala.trim()
  return { code: ROOM_CODES[raw.toLowerCase()] ?? slugify(raw), name: ROOM_NAMES[raw.toLowerCase()] ?? raw, kind: 'room-type' }
}

/** Tipos de sala y proyecciones de una película, con los mismos códigos que usan los filtros de la cartelera. */
export function formatsOf(formatos: D.FormatoDto[]): ComplexFormat[] {
  const seen = new Map<string, ComplexFormat>()
  for (const formato of formatos) {
    const projection = formato.nombreFormato.trim()
    const proj: ComplexFormat = { code: slugify(projection), name: PROJECTIONS[projection.toLowerCase()] ?? projection, kind: 'projection' }
    for (const format of [roomTypeOf(formato.tipoSala), proj]) if (format.code && !seen.has(format.code)) seen.set(format.code, format)
  }
  return [...seen.values()]
}

/**
 * Tipos de sala de cada cine y su proyección 3D (id del cine → formatos), deducidos de la cartelera completa
 * porque `/complejos` no los publica. Solo aparecen las salas con funciones programadas; el 2D se omite porque
 * lo tienen todos.
 */
export function complexFormatsOf(cartelera: D.CarteleraDto[]): Record<string, ComplexFormat[]> {
  const byComplex = new Map<string, Map<string, ComplexFormat>>()
  for (const movie of cartelera) {
    for (const formato of movie.formatos) {
      const room = roomTypeOf(formato.tipoSala)
      const raw = formato.nombreFormato.trim()
      const projection: ComplexFormat = { code: slugify(raw), name: PROJECTIONS[raw.toLowerCase()] ?? raw, kind: 'projection' }
      for (const horario of formato.horarios) {
        for (const funcion of horario.funciones) {
          const key = String(funcion.complejoId)
          const formats = byComplex.get(key) ?? new Map<string, ComplexFormat>()
          formats.set(room.code, room)
          if (projection.code && projection.code !== '2d') formats.set(projection.code, projection)
          byComplex.set(key, formats)
        }
      }
    }
  }
  // Experiencias, después la proyección (3D) y la sala tradicional al final.
  const rank = (format: ComplexFormat) => {
    if (format.kind === 'projection') return ROOM_ORDER.length - 1.5
    const index = ROOM_ORDER.indexOf(format.code)
    return index < 0 ? ROOM_ORDER.length - 2 : index
  }
  return Object.fromEntries([...byComplex].map(([id, formats]) =>
    [id, [...formats.values()].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))]))
}

export function toScreenings(movieId: number, formatos: D.FormatoDto[]): Screening[] {
  return formatos.flatMap(formato => formato.horarios.flatMap(horario => horario.funciones.map(funcion => {
    const startsAt = zonedInstant(horario.fecha, hhmm(horario.horaInicio))
    // Una función que cruza la medianoche termina al día siguiente.
    const endDate = hhmm(funcion.horaTermino) < hhmm(horario.horaInicio) ? addDays(horario.fecha, 1) : horario.fecha
    const roomType = roomTypeOf(formato.tipoSala)
    const projection = formato.nombreFormato.trim()
    return {
      id: String(funcion.funcionId),
      movieId: String(movieId),
      complexId: String(funcion.complejoId),
      startsAt,
      endsAt: zonedInstant(endDate, hhmm(funcion.horaTermino)),
      businessDate: horario.fecha,
      room: {
        id: String(funcion.salaId),
        label: funcion.nombreSala,
        type: { code: roomType.code, name: roomType.name }
      },
      projection: { code: slugify(projection), name: PROJECTIONS[projection.toLowerCase()] ?? projection },
      language: { code: LANGUAGE_CODES[normalizeText(funcion.idioma)] ?? slugify(funcion.idioma), name: funcion.idioma },
      status: startsAt.getTime() <= Date.now() ? 'closed' : 'on-sale',
      // La cartelera no publica ocupación ni precios; se conocen al abrir el mapa de la sala.
      occupancy: { unavailable: 0, capacity: 0 },
      fromPriceCents: 0,
      layout: { id: String(funcion.funcionId), version: 1 }
    } satisfies Screening
  })))
}

/* Sala */

export const seatLabel = (seat: { fila: string; columna: number; numero: string | null }) => `${seat.fila}${seat.numero ?? seat.columna}`

/** Reproduce la orientación física de la sala: la columna 1 queda a la derecha, como en el frontend anterior. */
export function toSeatLayout(mapa: D.MapaSala): SeatLayout {
  const columns = mapa.asientos.reduce((max, seat) => Math.max(max, seat.columna), 1)
  const rows = new Map<string, (SeatCell | null)[]>()
  for (const seat of mapa.asientos) {
    let row = rows.get(seat.fila)
    if (!row) {
      row = Array.from({ length: columns }, () => null)
      rows.set(seat.fila, row)
    }
    const type = normalizeText(seat.tipoAsiento)
    row[columns - seat.columna] = {
      id: String(seat.asientoId),
      label: seatLabel(seat),
      kind: seat.esAccesible || type === 'silla de ruedas' ? 'accessible' : type === 'vip' ? 'premium' : 'standard'
    }
  }
  return { id: String(mapa.funcionId), version: 1, rows: [...rows].map(([label, cells]) => ({ label, cells })) }
}

const SEAT_STATUS: Record<string, SeatStatus> = { disponible: 'available', reservado: 'held', vendido: 'sold', bloqueado: 'blocked' }
export const toSeatStatus = (estado: string): SeatStatus => SEAT_STATUS[estado.trim().toLowerCase()] ?? 'blocked'

/* Tarifas */

/** Id que el flujo de compra usa como tipo por omisión. Se traduce a la tarifa general del área de cada asiento. */
export const GENERAL_TICKET = 'tt-general'

const GENERAL_NAMES = [/^admisi[oó]n general$/i, /^adulto$/i, /^(admisi[oó]n general|general)\b/i, /^evento especial$/i]

export function generalFare(tarifas: D.TarifaFuncion[], area: string): D.TarifaFuncion | undefined {
  const zone = tarifas.filter(tarifa => tarifa.areaCategoryCode === area)
  for (const pattern of GENERAL_NAMES) {
    const found = zone.find(tarifa => pattern.test(tarifa.nombre.trim()))
    if (found) return found
  }
  return zone[0]
}

/** Área con más butacas: sus precios son los que se muestran por tipo de boleto. */
export function mainArea(mapa: D.MapaSala): string {
  const count = new Map<string, number>()
  for (const seat of mapa.asientos) count.set(seat.areaCategoryCode, (count.get(seat.areaCategoryCode) ?? 0) + 1)
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? mapa.tarifas[0]?.areaCategoryCode ?? ''
}

export function toTicketPrices(mapa: D.MapaSala): TicketPrice[] {
  const area = mainArea(mapa)
  const general = generalFare(mapa.tarifas, area)
  return mapa.tarifas.filter(tarifa => tarifa.areaCategoryCode === area).map(tarifa => ({
    ticketTypeId: tarifa === general ? GENERAL_TICKET : String(tarifa.tipoBoletoId),
    name: tarifa.nombre,
    description: tarifa.cargo > 0 ? 'Incluye cargo por servicio en línea al pagar.' : '',
    priceCents: cents(tarifa.precio),
    serviceFeeCents: cents(tarifa.cargo),
    ...extraFeeOf(mapa),
    allowed: true,
    reason: null
  }))
}

/** Cargo por boleto aparte del precio (lentes de una función 3D). Una API anterior no lo envía: sin cargo. */
export function extraFeeOf(mapa: D.MapaSala): { extraFeeCents: number; extraFeeLabel: string | null } {
  const amount = cents(mapa.cargoExtra ?? 0)
  return { extraFeeCents: amount, extraFeeLabel: amount > 0 ? mapa.conceptoExtra ?? 'Cargo adicional' : null }
}

/** Tarifa de un asiento para el tipo elegido. El tipo general y los tipos sin precio en esa área usan la general. */
export function fareFor(mapa: D.MapaSala, seatId: number, ticketTypeId: string): D.TarifaFuncion | undefined {
  const seat = mapa.asientos.find(item => item.asientoId === seatId)
  if (!seat) return undefined
  const exact = ticketTypeId === GENERAL_TICKET ? undefined
    : mapa.tarifas.find(tarifa => String(tarifa.tipoBoletoId) === ticketTypeId && tarifa.areaCategoryCode === seat.areaCategoryCode)
  return exact ?? generalFare(mapa.tarifas, seat.areaCategoryCode)
}

/* Dulcería */

export const popcornFlavors = (rule: D.Regla) => rule.saboresPalomitas ?? (rule.bloquePalomitas != null && rule.tipoModificador === 'flavor')

/** Precio unitario igual al de `CalculadoraPrecioDulceriaContext`: la variante sustituye la portada, los sabores de palomitas cobran el más caro. */
export function unitPriceCents(product: D.ProductoDto, optionIds: number[]): number {
  let base = cents(product.precio ?? 0)
  let extras = 0
  for (const rule of product.reglas) {
    let charge: number | undefined
    for (const option of rule.opciones) {
      if (!optionIds.includes(option.opcionId)) continue
      if (option.precioVariante != null) base = cents(option.precioVariante)
      else {
        const selectedPrice = optionIds.map(id => option.extrasPorOpcion?.[id]).find(amount => amount !== undefined)
        const extra = cents(selectedPrice ?? option.extra)
        charge = popcornFlavors(rule) ? Math.max(charge ?? extra, extra) : (charge ?? 0) + extra
      }
    }
    extras += charge ?? 0
  }
  return base + extras
}

const RULE_KINDS: Record<string, string> = { size: 'size', flavor: 'flavor', popcorn: 'flavor', extra: 'extra', ingredient: 'extra', compound: 'choice' }

/** Solo URLs absolutas https: la CSP del sitio no carga imágenes por http y una ruta relativa no tiene servidor. */
export function imageUrl(value: string | null | undefined): string | null {
  if (!value?.trim()) return null
  try {
    const url = new URL(value.trim())
    return url.protocol === 'https:' ? url.href : null
  } catch {
    return null
  }
}

const ICE = /\bhielos?\b/i
/** Regla de hielo: por su título o porque todas sus opciones son de hielo. */
function isIceRule(rule: D.Regla) {
  return ICE.test(`${rule.titulo} ${rule.grupoTitulo ?? ''}`) || (rule.opciones.length > 0 && rule.opciones.every(option => ICE.test(option.nombre)))
}

function modifierTitle(rule: D.Regla, productName: string): string {
  const group = rule.grupoTitulo?.trim().replace(
    /^(?:selecciona(?:r)?|elige|personalizar)\s+(?:(?:el sabor|el tama[ñn]o|la preparaci[óo]n)\s+de\s+)?(?:(?:tus?|el|las?)\s+)?/i, ''
  )
  const name = group && group !== rule.titulo ? group.charAt(0).toLocaleUpperCase('es-MX') + group.slice(1) : productName
  const rawTitle = rule.titulo.trim()
  const title = normalizeText(rawTitle)
  let action: string
  if (isIceRule(rule)) action = 'SELECCIONA LA CANTIDAD DE HIELO'
  else if (title.includes('primera mitad')) action = 'SELECCIONA EL SABOR DE LA PRIMERA MITAD'
  else if (title.includes('segunda mitad')) action = 'SELECCIONA EL SABOR DE LA SEGUNDA MITAD'
  else if (title.includes('preparacion')) action = 'SELECCIONA LA PREPARACIÓN'
  else if (title === 'tipo de hot dog') action = 'SELECCIONA EL TIPO DE HOT DOG'
  else if (title.includes('topping')) action = 'SELECCIONA TUS TOPPINGS'
  else if (rule.tipoModificador === 'size' && /\bsabor\b/.test(title)) action = 'SELECCIONA EL SABOR'
  else if (rule.tipoModificador === 'size' || /\btamano\b/.test(title)) action = 'SELECCIONA EL TAMAÑO'
  else if (rule.tipoModificador === 'flavor' || rule.tipoModificador === 'popcorn') action = 'SELECCIONA EL SABOR'
  else if (rule.tipoModificador === 'extra') action = 'SELECCIONA TUS EXTRAS'
  else if (/^(?:selecciona|elige)\s+\S/i.test(rawTitle))
    action = rawTitle.replace(/^elige\b/i, 'selecciona').toLocaleUpperCase('es-MX')
  else action = 'SELECCIONA TU OPCIÓN'
  return `${name}: ${action}`
}

export function toProduct(dto: D.ProductoDto, category: D.CategoriaDulceriaDto): Product {
  const base = cents(dto.precio ?? 0)
  const seen = new Set<number>()
  const rules = dto.reglas.filter(rule => !seen.has(rule.reglaId) && seen.add(rule.reglaId))
  return {
    id: String(dto.productoId),
    name: dto.nombreProducto,
    description: dto.descripcion ?? '',
    category: { code: String(category.categoriaId), name: category.nombreCategoria },
    structure: dto.estructura,
    basePriceCents: base,
    imageUrl: imageUrl(dto.imagenUrl),
    available: dto.disponible !== false && dto.catalogoId != null && dto.precio != null &&
      rules.every(rule => rule.tamanosAplicables || isIceRule(rule) || rule.opciones.filter(option => option.disponible !== false).length >= rule.min),
    requiresTicketCode: false,
    rules: rules.map(rule => ({
      id: String(rule.reglaId),
      title: modifierTitle(rule, dto.nombreProducto),
      ...(rule.grupoTitulo ? { groupKey: rule.grupoTitulo } : {}),
      ...(rule.tamanosAplicables ? { appliesToSizes: rule.tamanosAplicables.map(String) } : {}),
      kind: RULE_KINDS[rule.tipoModificador] ?? 'choice',
      // El hielo nunca es obligatorio, aunque el catálogo lo marque con mínimo (de feature-mejoras-back).
      min: isIceRule(rule) ? 0 : rule.min,
      max: rule.max,
      allowSplit: false,
      ...(rule.repartirPorcion ? { portionSplit: true } : {}),
      // `NormalizadorLimitesSaboresHandler`: el máximo de sabores depende del tamaño elegido.
      ...(rule.maximosPorTamano ? { maxByOption: Object.fromEntries(Object.entries(rule.maximosPorTamano)) } : {}),
      chargeHighest: popcornFlavors(rule),
      fixedSelection: rule.seleccionFija === true,
      options: rule.opciones.map(option => {
        const includedSize = rule.seleccionFija && rule.tipoModificador === 'size' ? normalizeText(option.nombre.trim()) : ''
        const includedJumbo = includedSize === 'jumbo'
        const catalogImage = option.imagenUrl || null
        return {
          id: String(option.opcionId),
          name: option.nombre,
          // Una variante reemplaza el precio de portada; se muestra como diferencia.
          extraCents: option.precioVariante != null ? cents(option.precioVariante) - base : cents(option.extra),
          ...(option.extrasPorOpcion ? { extraCentsByOption: Object.fromEntries(
            Object.entries(option.extrasPorOpcion).map(([id, amount]) => [id, cents(amount)])) } : {}),
          isDefault: option.esPredeterminada === true,
          available: option.disponible !== false,
          imageUrl: includedJumbo && (!catalogImage || /\/generic\.png$/i.test(catalogImage))
            ? 'https://foods-static-content.cinepolis.com/redesign/MX/ingredients/refresco_jumbo_icon.png' : catalogImage,
          ...(includedJumbo ? { capacityLabel: '1.2 L' } : includedSize === 'mediano' && /591\s*ml/i.test(dto.descripcion ?? '')
            ? { capacityLabel: '591 ml' } : {})
        }
      })
    }))
  }
}

/* Compras */

const PURCHASE_STATUS: Record<string, PurchaseStatus> = {
  pagada: 'confirmed', pendiente: 'payment-pending', cancelada: 'cancelled', reembolsada: 'refunded',
  activo: 'confirmed', usado: 'confirmed', vencido: 'confirmed'
}

/** `YYYY-MM-DD HH:mm` o ISO sin zona: hora local del complejo. */
export function localInstant(value: string): Date {
  const [date = '', time = '00:00'] = value.replace('T', ' ').split(' ')
  return zonedInstant(date, time.slice(0, 5))
}

export function toPurchase(digital: D.TicketDigital, complexName?: string): Purchase {
  const { ticket } = digital
  const first = ticket.boletos[0]
  const subtotal = cents(ticket.subtotalBoletos) + cents(ticket.subtotalDulceria)
  return {
    id: ticket.orden.folio,
    status: PURCHASE_STATUS[ticket.orden.estado.trim().toLowerCase()] ?? 'confirmed',
    createdAt: localInstant(ticket.orden.fechaVenta),
    complex: { id: '', name: first ? complexDisplayName(first.nombreComercial) : complexName ?? 'Dulcería' },
    ticketCode: first ? ticket.orden.folio : null,
    admissionToken: digital.qrPayload,
    screening: first
      ? {
        id: String(first.funcionId),
        movieTitle: first.titulo,
        rating: '',
        startsAt: localInstant(first.horario),
        room: first.nombreSala,
        roomType: '',
        projection: '',
        language: ''
      }
      : null,
    tickets: ticket.boletos.map(boleto => ({
      seatLabel: seatLabel(boleto), ticketType: boleto.tipoBoleto, priceCents: cents(boleto.precioUnitario),
      extraCents: cents(boleto.cargoExtra ?? 0), extraLabel: boleto.cargoExtra ? boleto.conceptoExtra ?? 'Cargo adicional' : null
    })),
    items: ticket.productos.map(producto => ({
      name: producto.nombreProducto,
      detail: producto.opciones.join(', '),
      quantity: producto.cantidad,
      totalCents: cents(producto.precioUnitario) * producto.cantidad
    })),
    pickup: null,
    linkedTicketCode: null,
    totals: {
      subtotalCents: subtotal,
      serviceFeeCents: cents(ticket.orden.cargoServicio),
      extraFeeCents: cents(ticket.orden.cargoExtraTotal ?? 0),
      discountCents: cents(ticket.orden.descuentoTotal ?? 0),
      totalCents: cents(ticket.orden.importeTotal)
    },
    promotionTitle: ticket.promociones?.[0]?.nombre ?? null,
    promotions: (ticket.promociones ?? []).map(item => ({ title: item.nombre, quantity: item.cantidad, discountCents: cents(item.descuento) })),
    paidWithPoints: isPointsPayment(ticket.orden.formaPago),
    pointsRedeemedCents: cents(ticket.puntosCanjeados ?? (isPointsPayment(ticket.orden.formaPago) ? ticket.orden.importeTotal : 0)),
    pointsEarnedCents: cents(ticket.puntosAcreditados),
    cancellation: { allowed: false, until: null, reason: 'La cancelación en línea aún no está disponible. Acude a taquilla.' },
    refund: { status: 'none', amountCents: 0 },
    payment: { kind: 'none' }
  }
}

/** Forma de pago que acepta `PagoCompra`. */
export function paymentMethod(method: string): D.PagoCompra['formaPago'] {
  const map: Record<string, D.PagoCompra['formaPago']> = { card: 'Tarjeta', paypal: 'PayPal', clicktopay: 'ClickToPay', aplazo: 'Aplazo', points: 'Puntos' }
  return map[method.toLowerCase()] ?? 'Tarjeta'
}

export const isPointsPayment = (formaPago: string) => formaPago.trim().toLowerCase() === 'puntos'

/* Club */

/** Usuario Club que pide `/auth/registro` y el formulario no: la parte local del correo y 4 cifras al azar. */
export function clubUsername(email: string, random = Math.random): string {
  const base = email.split('@')[0]!.normalize('NFD').replace(/[^a-zA-Z0-9._-]/g, '').toLowerCase().slice(0, 40) || 'socio'
  return `${base}${String(Math.floor(random() * 10000)).padStart(4, '0')}`
}

/**
 * Membresía a partir de `/club/perfil`. La API no publica el historial de puntos: los movimientos salen
 * de las compras del socio (`puntosAcreditados` abona; pagar con puntos descuenta el total o la parte pagada con puntos).
 */
export function toClubMembership(profile: D.PerfilClub, purchases: Purchase[]): ClubMembership {
  const movements = purchases.flatMap(purchase => {
    // Un pedido solo de dulcería sin complejo conocido ya se llama «Dulcería» (ver `toPurchase`).
    const place = purchase.complex.name
    const description = purchase.screening?.movieTitle ?? (place === 'Dulcería' ? place : `Dulcería · ${place}`)
    if (purchase.paidWithPoints) return [{ purchaseId: purchase.id, at: purchase.createdAt, description, pointsCents: -purchase.totals.totalCents }]
    return [
      ...(purchase.pointsEarnedCents > 0 ? [{ purchaseId: purchase.id, at: purchase.createdAt, description, pointsCents: purchase.pointsEarnedCents }] : []),
      ...(purchase.pointsRedeemedCents > 0
        ? [{ purchaseId: purchase.id, at: purchase.createdAt, description: `${description} · pagado con puntos`, pointsCents: -purchase.pointsRedeemedCents }]
        : [])
    ]
  }).sort((a, b) => b.at.getTime() - a.at.getTime())
  return {
    memberNumber: profile.numeroTarjeta,
    username: profile.usuarioCc,
    email: profile.correo,
    firstName: profile.nombre,
    lastName: profile.apellidos,
    gender: profile.genero,
    postalCode: profile.codigoPostal,
    phone: profile.telefono,
    levelName: profile.nombreNivel,
    pointsPercent: profile.porcentajeAcumulacionPuntos,
    visits: profile.visitasSemestreActual,
    nextLevel: profile.siguienteNivel && profile.metaVisitas !== null ? { name: profile.siguienteNivel, minVisits: profile.metaVisitas } : null,
    pointsBalanceCents: cents(profile.puntosAcumulados),
    pointsExpireOn: profile.puntosVencenFecha || null,
    movements
  }
}
