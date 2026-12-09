/**
 * Puertos: lo que la interfaz necesita del backend. Los implementa `src/adapters/cinepolis` sobre la API del equipo,
 * con el transporte real o el simulado (`src/mocks`). Las vistas solo conocen estas interfaces.
 */
import type {
  Banner, Bootstrap, Complex, ComplexFormat, FaqItem, HomeContent, Hold, Id, InfoPage, ItemSelection, Movie, MovieStage, Product, Promotion,
  Purchase, Quote, QuoteRequest, Registration, Screening, SeatEvent, SeatLayout, SeatSnapshot, Session, TicketCodeGrant, TicketPrice,
  Customer, CardLink, ClubMembership, ClubProgram, ClubMemberBenefit, PointsUse
} from './models'

export interface MovieQuery {
  /** Vacío: la cartelera de todos los complejos. */
  complexIds: Id[]
  stage?: MovieStage
  specialEvents?: boolean
  /** `popularity`: las más vistas primero (boletos vendidos recientes), solo películas a la venta. */
  sort?: 'popularity'
  limit?: number
}

export interface ScreeningQuery {
  complexIds: Id[]
  date: string
  movieId?: Id
}

export interface CatalogPort {
  bootstrap(signal?: AbortSignal): Promise<Bootstrap>
  listMovies(query: MovieQuery, signal?: AbortSignal): Promise<Movie[]>
  getMovie(slug: string, signal?: AbortSignal): Promise<Movie>
  listScreenings(query: ScreeningQuery, signal?: AbortSignal): Promise<Screening[]>
  getScreening(id: Id, signal?: AbortSignal): Promise<Screening>
  /** Fechas con funciones a la venta de una película, o de toda la cartelera si `movieId` es null. */
  listScreeningDates(movieId: Id | null, complexIds: Id[], signal?: AbortSignal): Promise<string[]>
  /** Fechas con funciones a la venta de cada película en esos cines (id de película → fechas ordenadas). */
  listMovieDates(complexIds: Id[], signal?: AbortSignal): Promise<Record<Id, string[]>>
  /**
   * Catálogo de próximos estrenos de todos los cines, como «Próximamente» de cinepolis.com: películas sin funciones
   * todavía, en preventa o con su primera función después de mañana. `releaseDate` queda vacío si no hay fecha.
   */
  listUpcoming(signal?: AbortSignal): Promise<Movie[]>
  /** Tipos de sala de cada cine (id del cine → formatos), para el buscador, el selector y las experiencias. */
  listComplexFormats(signal?: AbortSignal): Promise<Record<Id, ComplexFormat[]>>
}

export interface SeatsPort {
  getLayout(layoutId: Id, version: number, signal?: AbortSignal): Promise<SeatLayout>
  getSeatState(screeningId: Id, signal?: AbortSignal): Promise<SeatSnapshot>
}

export type ChannelStatus = 'connecting' | 'connected' | 'reconnecting' | 'disconnected'

export interface SeatChannelPort {
  /** Se suscribe a una función. `onReconnected` indica que se perdieron eventos y hay que resincronizar. */
  subscribe(
    screeningId: Id,
    handlers: { onEvent: (event: SeatEvent) => void; onStatus: (status: ChannelStatus) => void; onReconnected: () => void }
  ): Promise<() => Promise<void>>
}

export interface CheckoutPort {
  getTicketPrices(screeningId: Id, signal?: AbortSignal): Promise<TicketPrice[]>
  createHold(screeningId: Id, seatIds: Id[], idempotencyKey: string): Promise<Hold>
  getHold(holdId: Id): Promise<Hold>
  updateHold(holdId: Id, seatIds: Id[]): Promise<Hold>
  releaseHold(holdId: Id): Promise<void>
  /** Renueva el apartado mientras el cliente está activo: así solo vence por inactividad. */
  renewHold(holdId: Id): Promise<Hold>
  validateTicketCode(code: string, complexId: Id): Promise<TicketCodeGrant>
  createQuote(request: QuoteRequest): Promise<Quote>
  /** Valida una tarjeta Mastercard para sus promociones (todos sus dígitos). Devuelve una credencial y la terminación. */
  validatePromotionCard(number: string): Promise<{ token: string; last4: string }>
  createPurchase(input: { quoteId: Id; customer: Customer; paymentMethod: string; termsAccepted: boolean; points?: PointsUse | null; cardLast4?: string }, idempotencyKey: string): Promise<Purchase>
  getPurchase(id: Id, signal?: AbortSignal): Promise<Purchase>
  findPurchaseByKey(idempotencyKey: string): Promise<Purchase | null>
  listMyPurchases(signal?: AbortSignal): Promise<Purchase[]>
  cancelPurchase(id: Id, idempotencyKey: string): Promise<Purchase>
}

export interface FoodPort {
  listProducts(complexId: Id, signal?: AbortSignal): Promise<Product[]>
}

export interface AccountPort {
  getSession(signal?: AbortSignal): Promise<Session>
  /** Envía un código de un solo uso. En simulación devuelve el código para mostrarlo. */
  requestCode(email: string): Promise<{ resendAfterSeconds: number; devCode: string | null }>
  verifyCode(email: string, code: string): Promise<Session>
  /**
   * Comprueba el código sin usarlo (alta y vinculación), para avisar en cuanto se escribe. Falla con `OTP_INVALID` si es
   * incorrecto o venció. Devuelve `null` si el backend no lo ofrece: entonces el código se valida al final.
   */
  checkCode(email: string, code: string): Promise<{ hasAccount: boolean } | null>
  /** Crea la cuenta y abre sesión. Opcional: solo lo ofrecen los backends con alta de socios. */
  register?(input: Registration): Promise<Session>
  /** Vincula una tarjeta física y abre sesión. Si el backend aún no lo ofrece, falla con `NOT_AVAILABLE`. */
  linkCard(input: CardLink): Promise<Session>
  signOut(): Promise<Session>
}

/** El alta en el Club está en `AccountPort.register`: con esta API solo los socios inician sesión. */
export interface ClubPort {
  getProgram(signal?: AbortSignal): Promise<ClubProgram>
  /** `null` si no hay sesión iniciada. */
  getMembership(signal?: AbortSignal): Promise<ClubMembership | null>
  listMemberBenefits?(signal?: AbortSignal): Promise<ClubMemberBenefit[]>
}

export interface ContentPort {
  getHome(signal?: AbortSignal): Promise<HomeContent>
  /** Anuncios vigentes del carrusel; sin cines, solo los que aplican a todos. */
  listBanners(complexIds: Id[], signal?: AbortSignal): Promise<Banner[]>
  /** Promociones vigentes: las generales y las de estos cines (sin cines, solo las generales). */
  listPromotions(complexIds: string[], signal?: AbortSignal): Promise<Promotion[]>
  getPage(slug: string, signal?: AbortSignal): Promise<InfoPage>
  getFaq(signal?: AbortSignal): Promise<FaqItem[]>
}

export interface Services {
  mode: 'mock' | 'cinepolis'
  catalog: CatalogPort
  seats: SeatsPort
  seatChannel: SeatChannelPort
  checkout: CheckoutPort
  food: FoodPort
  account: AccountPort
  club: ClubPort
  content: ContentPort
}

export type { Complex, ItemSelection }
