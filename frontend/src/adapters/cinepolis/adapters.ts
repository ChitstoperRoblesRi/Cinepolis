/**
 * Puertos del frontend implementados sobre la API del equipo (`backend/Cinepolis.API`).
 * Diferencias con el contrato que espera el borrador, resueltas aquí y no en las vistas:
 * - La cartelera llega agrupada por película, formato y horario; se aplana en funciones.
 * - No hay endpoint de una sola función: se busca en lo ya consultado o en la cartelera de su complejo.
 * - Los apartados viven en el hub de SignalR, no en REST (ver `hub.ts`).
 * - No hay cotización previa: el total se calcula aquí con las mismas reglas del backend y se envía
 *   como `totalEsperado`; si no coincide, la API responde 409 y la interfaz pide revisar el total.
 * - No hay idempotencia ni cancelación en el servidor.
 * - El Club publica solo el perfil del socio: los niveles de referencia están en `content.ts` y el historial
 *   de puntos se arma con las compras del socio.
 *
 * El transporte se inyecta: con la API real es `fetch` y SignalR; en modo simulación, `src/mocks`
 * entrega un `fetch` y una conexión falsos que hablan el mismo contrato.
 */
import type { Services } from '@/domain/ports'
import type { Bootstrap, Complex, Movie, Purchase, Quote, QuoteLine, QuoteRequest, Screening, Session } from '@/domain/models'
import { ApiError, toApiError } from '@/shared/lib/errors'
import { normalizeText } from '@/shared/lib/text'
import { addDays, dateInZone } from '@/shared/lib/datetime'
import { createApiClient, readToken, saveToken } from './client'
import { createSalaHubClient, type HubLike } from './hub'
import { CLUB_BENEFITS, CLUB_FAQ, CLUB_LEVEL_RULES, CLUB_LEVELS, CLUB_PERKS, FAQ, FIXED_BANNERS, HIGHLIGHTS, PAGES, promotions } from './content'
import * as M from './mappers'
import type * as D from './dto'

const GUEST_FOLIOS_KEY = 'cinepolis.foliosInvitado'
const PURCHASE_KEYS = 'cp-purchase-keys'
const BILLBOARD_TTL = 2 * 60_000
const PRODUCTS_TTL = 5 * 60_000
/** Películas que puede tener el carrusel del inicio (el sitio oficial muestra 8 diapositivas). */
const FEATURED_MOVIES = 8
const QUOTE_MINUTES = 10
const GUEST: Session = { kind: 'guest', email: null, displayName: null, csrfToken: null }

function guestFolios(): string[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(GUEST_FOLIOS_KEY) ?? '[]')
    return Array.isArray(data) ? data.filter((folio): folio is string => typeof folio === 'string' && /^WEB-[A-F0-9]{40}$/.test(folio)) : []
  } catch { return [] }
}
function rememberGuestFolio(folio: string) {
  try { localStorage.setItem(GUEST_FOLIOS_KEY, JSON.stringify([folio, ...guestFolios().filter(item => item !== folio)])) } catch { /* El folio sigue en la confirmación. */ }
}
function purchaseKeys(): Record<string, string> {
  try { return JSON.parse(sessionStorage.getItem(PURCHASE_KEYS) ?? '{}') as Record<string, string> } catch { return {} }
}
function rememberPurchaseKey(key: string, folio: string) {
  try { sessionStorage.setItem(PURCHASE_KEYS, JSON.stringify({ ...purchaseKeys(), [key]: folio })) } catch { /* Solo sirve para reintentos. */ }
}

/** Promesa en caché con vencimiento; si falla, se olvida para reintentar. */
function cached<T>(store: Map<string, { at: number; value: Promise<T> }>, key: string, ttl: number, load: () => Promise<T>): Promise<T> {
  const hit = store.get(key)
  if (hit && Date.now() - hit.at < ttl) return hit.value
  const value = load()
  store.set(key, { at: Date.now(), value })
  value.catch(() => { if (store.get(key)?.value === value) store.delete(key) })
  return value
}

interface StoredQuote {
  quote: Quote
  request: QuoteRequest
  screeningId: string | null
  tickets: D.BoletoCompra[]
  products: D.ProductoCompra[]
}

interface ProductEntry { dto: D.ProductoDto; category: D.CategoriaDulceriaDto }

export interface Transport {
  mode: Services['mode']
  baseUrl: string
  fetchImpl?: typeof fetch
  connect: () => HubLike
}

export function createCinepolisAdapters(transport: Transport): Services {
  const api = createApiClient(transport.baseUrl, transport.fetchImpl)
  const hub = createSalaHubClient(transport.connect)

  let complexes: Promise<Complex[]> | null = null
  const billboards = new Map<string, { at: number; value: Promise<D.CarteleraDto[]> }>()
  const details = new Map<string, { at: number; value: Promise<D.DetallePeliculaDto> }>()
  const maps = new Map<string, { at: number; value: Promise<D.MapaSala> }>()
  const productStore = new Map<string, { at: number; value: Promise<Map<string, ProductEntry>> }>()
  const screenings = new Map<string, Screening>()
  const movieMeta = new Map<number, D.CarteleraDto>()
  const quotes = new Map<string, StoredQuote>()

  function loadComplexes(): Promise<Complex[]> {
    complexes ??= Promise.all([api.get<D.CiudadDto[]>('/ciudades'), api.get<D.ComplejoDto[]>('/complejos')])
      .then(([cities, list]) => {
        const names = new Map(cities.map(city => [city.ciudadId, city.nombreCiudad]))
        return list.map(item => M.toComplex(item, names.get(item.ciudadId) ?? ''))
      })
    complexes.catch(() => { complexes = null })
    return complexes
  }

  /** Vacío o todos los complejos: una sola consulta sin filtro de complejo. */
  async function scope(complexIds: string[]): Promise<(number | undefined)[]> {
    const all = await loadComplexes()
    const ids = [...new Set(complexIds)]
    return !ids.length || ids.length >= all.length ? [undefined] : ids.map(Number)
  }

  async function billboard(complexIds: string[], date?: string, signal?: AbortSignal): Promise<D.CarteleraDto[]> {
    const targets = await scope(complexIds)
    const lists = await Promise.all(targets.map(complejoId => {
      const key = `${complejoId ?? '*'}|${date ?? '*'}`
      return cached(billboards, key, BILLBOARD_TTL, () => api.get<D.CarteleraDto[]>('/cartelera', { query: { complejoId, fecha: date }, signal }))
    }))
    // Une la misma película de varios complejos sumando sus formatos.
    const merged = new Map<number, D.CarteleraDto>()
    for (const item of lists.flat()) {
      movieMeta.set(item.peliculaId, item)
      const current = merged.get(item.peliculaId)
      merged.set(item.peliculaId, current ? { ...current, formatos: [...current.formatos, ...item.formatos] } : item)
    }
    return [...merged.values()]
  }

  function index(movieId: number, formatos: D.FormatoDto[]): Screening[] {
    const list = M.toScreenings(movieId, formatos)
    for (const screening of list) screenings.set(screening.id, screening)
    return list
  }

  function detail(movieId: number, signal?: AbortSignal) {
    return cached(details, String(movieId), BILLBOARD_TTL, () => api.get<D.DetallePeliculaDto>(`/peliculas/${movieId}`, { signal }))
  }

  /** El mapa trae geometría, estado y tarifas. Se reutiliza un instante para no pedirlo dos veces al abrir la sala. */
  function mapa(screeningId: string, maxAgeMs = 1500) {
    return cached(maps, screeningId, maxAgeMs, () => api.get<D.MapaSala>(`/funciones/${encodeURIComponent(screeningId)}/asientos`))
  }

  function products(complexId: string) {
    return cached(productStore, complexId, PRODUCTS_TTL, async () => {
      const categories = await api.get<D.CategoriaDulceriaDto[]>('/dulceria', { query: { complejoId: Number(complexId) } })
      const entries = new Map<string, ProductEntry>()
      // La base tiene categorías repetidas que solo cambian en mayúsculas («Bebidas Frías» y «Bebidas frías»):
      // se juntan en la primera para no partir los productos en dos pestañas.
      const canonical = new Map<string, D.CategoriaDulceriaDto>()
      for (const category of categories) {
        const key = normalizeText(category.nombreCategoria)
        if (!canonical.has(key)) canonical.set(key, category)
        const shown = canonical.get(key)!
        for (const dto of [...category.productos, ...category.combos]) entries.set(String(dto.productoId), { dto, category: shown })
      }
      return entries
    })
  }

  /**
   * Promociones de una compra (`POST /ordenes/promociones`): los asientos van en el orden en que se eligieron, porque cada
   * promoción toma los primeros libres. Una API sin el endpoint (404/405) cotiza sin promociones.
   */
  async function evaluatePromotions(request: QuoteRequest, screeningId: string | null, tickets: D.BoletoCompra[],
    items: D.ProductoCompra[]): Promise<D.CotizacionPromociones | null> {
    if (!tickets.length && !items.length) return null
    try {
      return await api.post<D.CotizacionPromociones>('/ordenes/promociones', {
        funcionId: screeningId ? Number(screeningId) : null,
        complejoId: Number(request.complexId),
        asientos: tickets,
        productos: items,
        promociones: (request.promotions ?? []).filter(pick => pick.quantity > 0)
          .map(pick => ({ promocionId: Number(pick.id), cantidad: pick.quantity })),
        folios: request.codes ?? [],
        tarjetaPromocion: request.cardToken ?? null
      } satisfies D.SolicitudPromociones, { auth: true })
    } catch (error) {
      const apiError = toApiError(error)
      if (apiError.status === 404 || apiError.status === 405) return null
      throw apiError
    }
  }

  async function getPurchase(folio: string, signal?: AbortSignal): Promise<Purchase> {
    const digital = await api.get<D.TicketDigital>(`/ordenes/${encodeURIComponent(folio)}`, { signal, auth: true })
    return M.toPurchase(digital)
  }

  /** Compras ligadas a la cuenta Club (sin los folios de invitado de este navegador). */
  async function accountPurchases(signal?: AbortSignal): Promise<Purchase[]> {
    const folios = await api.get<string[]>('/ordenes', { signal, auth: true })
    const results = await Promise.allSettled(folios.slice(0, 20).map(folio => getPurchase(folio, signal)))
    return results.flatMap(result => result.status === 'fulfilled' ? [result.value] : [])
  }

  async function session(signal?: AbortSignal): Promise<Session> {
    if (!readToken()) return GUEST
    try {
      const profile = await api.get<D.PerfilClub>('/club/perfil', { signal, auth: true })
      return { kind: 'customer', email: profile.correo, displayName: profile.nombre, csrfToken: null }
    } catch (error) {
      if (toApiError(error).status === 401) return GUEST
      throw error
    }
  }

  return {
    mode: transport.mode,
    seatChannel: hub.seatChannel,

    catalog: {
      async bootstrap(): Promise<Bootstrap> {
        return {
          serverNow: new Date().toISOString(),
          complexes: await loadComplexes(),
          // La API no limita los días de venta: 14 es el mínimo visible y la barra llega hasta la última función.
          limits: { maxSeatsPerPurchase: 10, scheduleDays: 14, cancelMinutesBefore: 0 }
        }
      },
      async listMovies(query, signal) {
        // La API no publica popularidad ni fecha de estreno: se devuelven las películas con funciones.
        let movies: Movie[] = (await billboard(query.complexIds, undefined, signal)).map(item => {
          index(item.peliculaId, item.formatos)
          return M.toMovie(item)
        })
        // Próximos estrenos, de la fecha más cercana a la más lejana. La API no publica la fecha de estreno ni películas
        // sin funciones, así que cuentan las de preventa y las que tienen su primera función después de mañana:
        // la API omite las funciones que ya pasaron, y de noche una película en cartelera solo tiene funciones mañana.
        if (query.stage === 'coming-soon') {
          const tomorrow = addDays(dateInZone(new Date()), 1)
          movies = movies.filter(movie => movie.stage === 'coming-soon' || movie.stage === 'presale' || movie.releaseDate > tomorrow)
            .sort((a, b) => a.releaseDate.localeCompare(b.releaseDate) || a.title.localeCompare(b.title))
        } else if (query.stage) movies = movies.filter(movie => movie.stage === query.stage)
        if (query.specialEvents !== undefined) movies = movies.filter(movie => movie.isSpecialEvent === query.specialEvents)
        return query.limit ? movies.slice(0, query.limit) : movies
      },
      async getMovie(slug, signal) {
        const id = M.movieIdFromSlug(slug)
        if (id === null) throw new ApiError({ status: 404, code: 'NOT_FOUND' })
        const dto = await detail(id, signal)
        index(id, dto.formatos)
        const meta = movieMeta.get(id)
        // Las películas sin funciones no están en la cartelera: su categoría y banner llegan en la ficha.
        return M.toMovie({ ...dto, categoria: meta?.categoria ?? dto.categoria, bannerUrl: meta?.bannerUrl ?? dto.bannerUrl })
      },
      async listScreenings(query, signal) {
        // Fecha vacía: toda la cartelera, sin filtro de día (de feature-mejoras-back).
        const movies = await billboard(query.complexIds, query.date || undefined, signal)
        const wanted = new Set(query.complexIds)
        return movies
          .filter(movie => !query.movieId || String(movie.peliculaId) === query.movieId)
          .flatMap(movie => index(movie.peliculaId, movie.formatos))
          .filter(screening => !wanted.size || wanted.has(screening.complexId))
      },
      async getScreening(id) {
        const known = screenings.get(id)
        if (known) return known
        // Recarga directa de la compra: el mapa dice el complejo y su cartelera trae la función.
        const room = await mapa(id)
        await billboard([String(room.sala.complejoId)])
        for (const [movieId, meta] of movieMeta) index(movieId, meta.formatos)
        const found = screenings.get(id)
        if (!found) throw new ApiError({ status: 404, code: 'NOT_FOUND' })
        return found
      },
      async listScreeningDates(movieId, complexIds, signal) {
        const wanted = new Set(complexIds)
        const list = movieId === null
          ? (await billboard(complexIds, undefined, signal)).flatMap(movie => index(movie.peliculaId, movie.formatos))
          : index(Number(movieId), (await detail(Number(movieId), signal)).formatos)
        const dates = list
          .filter(screening => screening.status === 'on-sale' && (!wanted.size || wanted.has(screening.complexId)))
          .map(screening => screening.businessDate)
        return [...new Set(dates)].sort()
      },

      async listUpcoming(signal) {
        try {
          return (await api.get<D.ProximoEstrenoDto[]>('/peliculas/proximamente', { signal })).map(M.toUpcomingMovie)
        } catch (error) {
          // Una API anterior sin el endpoint: se usa la regla de la cartelera (preventa o primera función después de mañana).
          if (toApiError(error).status !== 404) throw error
          return this.listMovies({ complexIds: [], stage: 'coming-soon' }, signal)
        }
      },

      async listComplexFormats(signal) {
        return M.complexFormatsOf(await billboard([], undefined, signal))
      },

      async listMovieDates(complexIds, signal) {
        const wanted = new Set(complexIds)
        const result: Record<string, string[]> = {}
        for (const movie of await billboard(complexIds, undefined, signal)) {
          const dates = index(movie.peliculaId, movie.formatos)
            .filter(screening => screening.status === 'on-sale' && (!wanted.size || wanted.has(screening.complexId)))
            .map(screening => screening.businessDate)
          if (dates.length) result[String(movie.peliculaId)] = [...new Set(dates)].sort()
        }
        return result
      }
    },

    seats: {
      async getLayout(layoutId) {
        return M.toSeatLayout(await mapa(layoutId))
      },
      async getSeatState(screeningId) {
        const version = hub.version(screeningId)
        const room = await mapa(screeningId, 0)
        return { version, seats: Object.fromEntries(room.asientos.map(seat => [String(seat.asientoId), M.toSeatStatus(seat.estado)])) }
      }
    },

    checkout: {
      async getTicketPrices(screeningId) {
        return M.toTicketPrices(await mapa(screeningId))
      },
      createHold: (screeningId, seatIds) => hub.createHold(screeningId, seatIds),
      getHold: holdId => Promise.resolve().then(() => hub.getHold(holdId)),
      updateHold: (holdId, seatIds) => hub.updateHold(holdId, seatIds),
      releaseHold: holdId => hub.releaseHold(holdId),
      renewHold: holdId => hub.renewHold(holdId),
      validateTicketCode() {
        // La dulcería de esta API no exige folio de boletos.
        return Promise.reject(new ApiError({ status: 404, code: 'TICKET_CODE_NOT_FOUND' }))
      },

      async createQuote(request) {
        const hold = request.holdId ? hub.getHold(request.holdId) : null
        const lines: QuoteLine[] = []
        const tickets: D.BoletoCompra[] = []
        let serviceFee = 0
        let extraFee: { extraFeeCents: number; extraFeeLabel: string | null } = { extraFeeCents: 0, extraFeeLabel: null }
        if (hold) {
          const room = await mapa(hold.screeningId, 60_000)
          extraFee = M.extraFeeOf(room)
          for (const ticket of request.tickets) {
            const fare = M.fareFor(room, Number(ticket.seatId), ticket.ticketTypeId)
            const seat = room.asientos.find(item => String(item.asientoId) === ticket.seatId)
            if (!fare || !seat) throw new ApiError({ status: 409, code: 'SCREENING_CLOSED' })
            const unit = M.cents(fare.precio)
            const service = M.cents(fare.cargo)
            serviceFee += service
            tickets.push({ asientoId: seat.asientoId, tipoBoletoId: fare.tipoBoletoId })
            lines.push({ kind: 'ticket', description: fare.nombre, detail: `Asiento ${M.seatLabel(seat)}`, quantity: 1, unitCents: unit, totalCents: unit,
              seatId: ticket.seatId, extraCents: extraFee.extraFeeCents, serviceFeeCents: service })
          }
        }
        const items: D.ProductoCompra[] = []
        if (request.items.length) {
          const catalog = await products(request.complexId)
          for (const item of request.items) {
            const entry = catalog.get(item.productId)
            if (!entry) throw new ApiError({ status: 409, code: 'OUT_OF_STOCK' })
            const optionIds = item.choices.flatMap(choice => choice.optionIds).map(Number)
            const offered = new Set(entry.dto.reglas.flatMap(rule => rule.opciones)
              .filter(option => option.disponible !== false).map(option => option.opcionId))
            if (entry.dto.disponible === false || optionIds.some(id => !offered.has(id)))
              throw new ApiError({ status: 409, code: 'OUT_OF_STOCK' })
            const unit = M.unitPriceCents(entry.dto, optionIds)
            const names = entry.dto.reglas.flatMap(rule => rule.opciones).filter(option => optionIds.includes(option.opcionId)).map(option => option.nombre)
            items.push({ productoId: entry.dto.productoId, cantidad: item.quantity, catalogoId: entry.dto.catalogoId, opciones: optionIds })
            lines.push({ kind: 'product', description: entry.dto.nombreProducto, detail: names.join(', '), quantity: item.quantity, unitCents: unit, totalCents: unit * item.quantity })
          }
        }
        const subtotal = lines.reduce((total, line) => total + line.totalCents, 0)
        // Lentes 3D: por boleto, aparte del precio; la API los suma al total que valida.
        const extra = extraFee.extraFeeCents * tickets.length
        // Promociones: el servidor decide cuáles aplican y su descuento (la compra lo vuelve a calcular).
        const promos = await evaluatePromotions(request, hold?.screeningId ?? null, tickets, items)
        const discount = promos ? M.cents(promos.descuento) : 0
        if (promos) {
          const bySeat = new Map(promos.descuentoAsientos.map(item => [String(item.asientoId), M.cents(item.descuento)]))
          for (const line of lines) if (line.seatId && bySeat.has(line.seatId)) line.discountCents = bySeat.get(line.seatId)
        }
        const quote: Quote = {
          id: crypto.randomUUID(),
          lines,
          subtotalCents: subtotal,
          discountCents: discount,
          serviceFeeCents: serviceFee,
          extraFeeCents: extra,
          extraFeeLabel: extra > 0 ? extraFee.extraFeeLabel : null,
          totalCents: Math.max(0, subtotal + serviceFee + extra - discount),
          promotions: (promos?.promociones ?? []).map(M.toQuotePromotion),
          foodDiscountCents: promos ? M.cents(promos.descuentoDulceria) : 0,
          promotionsConflict: promos?.incompatibles ?? false,
          codes: (promos?.folios ?? []).map(item => ({ code: item.codigo, valid: item.valido, reason: item.motivo })),
          cardLast4: promos?.tarjeta ?? null,
          expiresAt: new Date(Math.min(Date.now() + QUOTE_MINUTES * 60_000, hold?.expiresAt.getTime() ?? Infinity))
        }
        quotes.set(quote.id, { quote, request, screeningId: hold?.screeningId ?? null, tickets, products: items })
        return quote
      },

      async createPurchase(input, idempotencyKey) {
        const known = purchaseKeys()[idempotencyKey]
        if (known) return getPurchase(known)
        const stored = quotes.get(input.quoteId)
        if (!stored || stored.quote.expiresAt.getTime() < Date.now()) throw new ApiError({ status: 409, code: 'QUOTE_EXPIRED' })
        const holdId = stored.request.holdId
        // Las promociones que el servidor aplicó, en el orden en que se eligieron.
        const applied = new Map(stored.quote.promotions.filter(item => item.status === 'applied').map(item => [item.id, item]))
        const promotions = (stored.request.promotions ?? []).flatMap(pick => {
          const item = applied.get(pick.id)
          return item ? [{ promocionId: Number(item.id), cantidad: item.quantity }] : []
        })
        const body: D.Checkout = {
          funcionId: stored.screeningId ? Number(stored.screeningId) : null,
          tokenReserva: holdId ? await hub.reservationToken(holdId) : null,
          asientos: stored.tickets,
          productos: stored.products,
          pago: {
            formaPago: M.paymentMethod(input.paymentMethod),
            nombre: `${input.customer.firstName} ${input.customer.lastName}`.trim().slice(0, 100),
            correo: input.customer.email,
            aceptaTerminos: input.termsAccepted,
            ...(input.cardLast4 ? { tarjetaPagoUltimos4: input.cardLast4 } : {}),
            totalEsperado: stored.quote.totalCents / 100,
            ...(input.points && (input.points.seatIds.length || input.points.foodCents > 0)
              ? { puntosAsientos: input.points.seatIds.map(Number), puntosDulceria: input.points.foodCents / 100 }
              : {})
          },
          ...(stored.screeningId ? {} : { complejoId: Number(stored.request.complexId) }),
          ...(promotions.length ? {
            promociones: promotions,
            folios: stored.request.codes ?? [],
            tarjetaPromocion: [...applied.values()].some(item => item.requiresCard) ? stored.request.cardToken ?? null : null
          } : {})
        }
        const digital = await api.post<D.TicketDigital>('/ordenes/checkout', body, { auth: true })
        const folio = digital.ticket.orden.folio
        rememberPurchaseKey(idempotencyKey, folio)
        // Solo las compras sin sesión del Club van al historial de invitado de este navegador.
        if (!readToken()) rememberGuestFolio(folio)
        quotes.delete(input.quoteId)
        if (holdId) hub.forgetHold(holdId)
        const complex = (await loadComplexes()).find(item => item.id === stored.request.complexId)
        return M.toPurchase(digital, complex?.name)
      },

      async validatePromotionCard(number) {
        try {
          const reply = await api.post<D.TarjetaValidada>('/ordenes/tarjeta-promocion', { numero: number.replace(/D/g, '') })
          return { token: reply.credencial, last4: reply.ultimos4 }
        } catch (error) {
          const apiError = toApiError(error)
          const message = Object.values(apiError.fields).flat()[0]
          if (apiError.status === 400 && message) throw new ApiError({ status: 409, code: 'CONFLICT', detail: message })
          if (apiError.status === 404 || apiError.status === 405)
            throw new ApiError({ status: 409, code: 'CONFLICT', detail: 'Las promociones con tarjeta aún no están disponibles.' })
          throw apiError
        }
      },

      getPurchase: (id, signal) => getPurchase(id, signal),

      async findPurchaseByKey(idempotencyKey) {
        const folio = purchaseKeys()[idempotencyKey]
        return folio ? getPurchase(folio) : null
      },

      async listMyPurchases(signal) {
        // Con sesión del Club, solo las compras de la cuenta; sin sesión, las que se hicieron como invitado en este navegador.
        const folios = (readToken() ? await api.get<string[]>('/ordenes', { signal, auth: true }).catch(() => []) : guestFolios()).slice(0, 20)
        const results = await Promise.allSettled(folios.map(folio => getPurchase(folio, signal)))
        return results.flatMap(result => result.status === 'fulfilled' ? [result.value] : [])
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      },

      cancelPurchase() {
        return Promise.reject(new ApiError({ status: 409, code: 'CONFLICT', detail: 'La cancelación en línea aún no está disponible. Acude a taquilla.' }))
      }
    },

    food: {
      async listProducts(complexId) {
        const catalog = await products(complexId)
        return [...catalog.values()].map(entry => M.toProduct(entry.dto, entry.category))
      }
    },

    account: {
      getSession: signal => session(signal),
      async requestCode(email) {
        // La API responde 202 sin cuerpo; solo el simulador agrega el código para mostrarlo.
        const reply = await api.post<{ codigoDesarrollo?: string } | undefined>('/auth/codigo', { correo: email })
        return { resendAfterSeconds: 60, devCode: reply?.codigoDesarrollo ?? null }
      },
      async verifyCode(email, code) {
        try {
          saveToken(await api.post<D.RespuestaLogin>('/auth/login', { correo: email, codigo: code }))
        } catch (error) {
          const apiError = toApiError(error)
          if (apiError.status === 401) throw new ApiError({ status: 401, code: 'CLUB_LOGIN_FAILED' })
          if (apiError.status === 400) throw new ApiError({ status: 400, code: 'OTP_INVALID' })
          throw apiError
        }
        return session()
      },
      async checkCode(email, code) {
        try {
          const reply = await api.post<{ valido: boolean; tieneCuenta: boolean }>('/auth/codigo/verificar', { correo: email, codigo: code })
          return { hasAccount: reply.tieneCuenta }
        } catch (error) {
          const apiError = toApiError(error)
          // Una API sin este endpoint: el código se valida al crear la cuenta.
          if (apiError.status === 404 || apiError.status === 405) return null
          if (apiError.status === 401 || apiError.status === 400) throw new ApiError({ status: 401, code: 'OTP_INVALID' })
          throw apiError
        }
      },
      async register(input) {
        try {
          saveToken(await api.post<D.RespuestaLogin>('/auth/registro', {
            correo: input.email, codigo: input.code, usuarioCc: input.username ?? M.clubUsername(input.email),
            nombre: input.firstName, apellidos: input.lastName, fechaNacimiento: input.birthDate,
            genero: input.gender ?? null, codigoPostal: input.postalCode ?? null, telefono: input.phone ?? null
          }))
        } catch (error) {
          const apiError = toApiError(error)
          // 401: código incorrecto, vencido o ya usado. 409: correo o usuario Club repetidos (se muestra su texto).
          if (apiError.status === 401) throw new ApiError({ status: 401, code: 'OTP_INVALID', detail: apiError.detail })
          throw apiError
        }
        return session()
      },
      /** Endpoint propuesto al backend (`POST /auth/vincular`); mientras no exista, se avisa que no está disponible. */
      async linkCard(input) {
        try {
          saveToken(await api.post<D.RespuestaLogin>('/auth/vincular', {
            correo: input.email, codigo: input.code, numeroTarjeta: input.cardNumber.replace(/\D/g, ''),
            nombre: input.firstName, apellidos: input.lastName, fechaNacimiento: input.birthDate
          }))
        } catch (error) {
          const apiError = toApiError(error)
          if (apiError.status === 404 || apiError.status === 405) {
            throw new ApiError({ status: 404, code: 'NOT_AVAILABLE', detail: 'La vinculación de tarjetas físicas aún no está disponible. Mientras tanto, puedes crear tu tarjeta digital.' })
          }
          if (apiError.status === 401) throw new ApiError({ status: 401, code: 'OTP_INVALID', detail: apiError.detail })
          throw apiError
        }
        return session()
      },
      signOut() {
        saveToken(null)
        return Promise.resolve(GUEST)
      }
    },

    club: {
      getProgram: () => Promise.resolve({ levels: CLUB_LEVELS, benefits: CLUB_BENEFITS, perks: CLUB_PERKS, levelRules: CLUB_LEVEL_RULES, faq: CLUB_FAQ }),
      async listMemberBenefits(signal) {
        const benefits = await api.get<D.BeneficioClub[]>('/club/beneficios', { auth: true, signal })
        return benefits.map(item => ({
          code: item.codigo, name: item.nombre, conditions: item.condiciones, requiresClubAccount: item.requiereCuentaClub
        }))
      },
      async getMembership(signal) {
        if (!readToken()) return null
        try {
          const [profile, purchases] = await Promise.all([
            api.get<D.PerfilClub>('/club/perfil', { signal, auth: true }),
            accountPurchases(signal)
          ])
          return M.toClubMembership(profile, purchases)
        } catch (error) {
          if (toApiError(error).status === 401) return null
          throw error
        }
      }
    },

    content: {
      /**
       * Películas del carrusel, como en cinepolis.com: primero los estrenos que vienen (de la fecha más cercana a la más
       * lejana) y después las de más funciones. Las que tienen imagen de fondo van antes que las que no.
       */
      async getHome(signal) {
        const [list, upcoming] = await Promise.all([
          billboard([], undefined, signal),
          api.get<D.ProximoEstrenoDto[]>('/peliculas/proximamente', { signal }).catch(() => [] as D.ProximoEstrenoDto[])
        ])
        const premiere = new Map(upcoming.map(item => [String(item.peliculaId), item.primeraFuncion ?? '9999-12-31']))
        const shows = (item: D.CarteleraDto) => item.formatos.reduce((sum, format) =>
          sum + format.horarios.reduce((count, slot) => count + slot.funciones.length, 0), 0)
        const ranked = list.map(item => ({ movie: M.toMovie(item), shows: shows(item) }))
          .sort((a, b) => Number(Boolean(b.movie.backdropUrl)) - Number(Boolean(a.movie.backdropUrl)) ||
            Number(premiere.has(b.movie.id)) - Number(premiere.has(a.movie.id)) ||
            (premiere.get(a.movie.id) ?? '').localeCompare(premiere.get(b.movie.id) ?? '') ||
            b.shows - a.shows)
        return { featuredMovieIds: ranked.slice(0, FEATURED_MOVIES).map(item => item.movie.id), highlights: HIGHLIGHTS }
      },
      async listBanners(complexIds, signal) {
        const query = new URLSearchParams(complexIds.map(id => ['complejoId', id]))
        try {
          const list = await api.get<D.BannerDto[]>(`/contenido/banners${complexIds.length ? `?${query}` : ''}`, { signal })
          // Mientras la base no tenga anuncios vigentes se muestran los fijos del sitio.
          return list.length ? list.map(M.toBanner) : FIXED_BANNERS
        } catch (error) {
          if (toApiError(error).status !== 404) throw error
          return FIXED_BANNERS
        }
      },
      async listPromotions(complexIds, signal) {
        const query = new URLSearchParams(complexIds.map(id => ['complejoId', id]))
        try {
          return (await api.get<D.PromocionDto[]>(`/contenido/promociones${complexIds.length ? `?${query}` : ''}`, { signal })).map(M.toPromotion)
        } catch (error) {
          // Una API anterior sin el endpoint: la promoción fija del sitio.
          if (toApiError(error).status !== 404) throw error
          return promotions()
        }
      },
      getPage(slug) {
        const page = PAGES[slug]
        return page ? Promise.resolve({ slug, ...page }) : Promise.reject(new ApiError({ status: 404, code: 'NOT_FOUND' }))
      },
      getFaq: () => Promise.resolve(FAQ)
    }
  }
}
