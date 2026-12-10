/**
 * Modelo del frontend. Es independiente del JSON del backend y de las tablas de la base de datos:
 * los adaptadores convierten hacia este modelo. Los catálogos abiertos (tipo de sala, proyección,
 * idioma) llegan como código y nombre para que un valor nuevo no rompa la interfaz.
 */
import type { Cents } from '@/shared/lib/money'

export type Id = string

export interface Labeled {
  code: string
  name: string
}

/** Formato que ofrece un complejo. Un tipo de sala (IMAX, 4DX) o una proyección (3D): define qué filtro aplica. */
export interface ComplexFormat extends Labeled {
  kind: 'room-type' | 'projection'
}

export interface Complex {
  id: Id
  slug: string
  name: string
  city: string
  /** En la base de datos, la versión VIP de una plaza es un complejo distinto. */
  kind: 'traditional' | 'vip'
  address: string
  timeZone: string
  /** Formatos de sus salas, para el buscador y el selector de cines. */
  formats: ComplexFormat[]
}

export interface Limits {
  maxSeatsPerPurchase: number
  scheduleDays: number
  cancelMinutesBefore: number
}

export interface Bootstrap {
  serverNow: string
  complexes: Complex[]
  limits: Limits
}

export type MovieStage = 'coming-soon' | 'presale' | 'premiere' | 'now-showing'

export interface Rating {
  code: string
  description: string
}

export interface CastMember {
  name: string
  role: 'director' | 'actor' | (string & {})
  /** Foto de la persona. La base aún no la guarda (haría falta `persona.foto_url`); sin ella se muestran sus iniciales. */
  photoUrl?: string | null
}

export interface Movie {
  id: Id
  /** Tipos de sala y proyecciones con funciones (de la cartelera). Sirve al buscador cuando los cines no publican sus formatos. */
  formats?: ComplexFormat[]
  /** Idiomas con funciones (español, subtitulada…), de la cartelera. */
  languages?: Labeled[]
  slug: string
  title: string
  synopsis: string
  durationMinutes: number
  rating: Rating
  genres: string[]
  isSpecialEvent: boolean
  /** Fecha de negocio. */
  releaseDate: string
  /** Etapa calculada por el servidor. */
  stage: MovieStage
  cast: CastMember[]
  /** Color de acento para el arte. Las imágenes llegarán después. */
  accent: string
  posterUrl: string | null
  backdropUrl: string | null
  trailerUrl: string | null
}

/** Anuncio del carrusel del inicio, administrado en la base (banner_promo). */
export interface Banner {
  id: Id
  title: string
  /** Imagen horizontal de fondo (los anuncios de la base); sin ella se usa el fondo de la marca. */
  imageUrl: string | null
  /** Ruta del sitio o URL externa. */
  href: string
  /* Solo los anuncios fijos del sitio: texto, botón e imagen del producto en el lugar del cartel. */
  text?: string
  ctaLabel?: string
  artUrl?: string | null
}

export type ScreeningStatus = 'on-sale' | 'sold-out' | 'closed' | 'cancelled'

export interface Screening {
  id: Id
  movieId: Id
  complexId: Id
  startsAt: Date
  endsAt: Date
  businessDate: string
  room: { id: Id; label: string; type: Labeled }
  projection: Labeled
  language: Labeled
  status: ScreeningStatus
  occupancy: { unavailable: number; capacity: number }
  fromPriceCents: Cents
  layout: { id: Id; version: number }
}

export type SeatKind = 'standard' | 'accessible' | 'companion' | 'premium'
export interface SeatCell {
  id: Id
  label: string
  kind: SeatKind
}
export interface SeatLayout {
  id: Id
  version: number
  rows: { label: string; cells: (SeatCell | null)[] }[]
}

export type SeatStatus = 'available' | 'held' | 'sold' | 'blocked'
export interface SeatSnapshot {
  version: number
  seats: Record<Id, SeatStatus>
}
export interface SeatEvent {
  screeningId: Id
  version: number
  changes: Record<Id, SeatStatus>
}

export interface TicketPrice {
  ticketTypeId: Id
  name: string
  description: string
  priceCents: Cents
  serviceFeeCents: Cents
  /** Cargo por boleto aparte del precio (lentes de una función 3D) y su concepto; 0 y null si no aplica. */
  extraFeeCents: Cents
  extraFeeLabel: string | null
  allowed: boolean
  reason: string | null
}

export interface Hold {
  id: Id
  screeningId: Id
  seatIds: Id[]
  expiresAt: Date
}

export interface Promotion {
  id: Id
  title: string
  tag: string
  description: string
  conditions: string
  validFrom: string
  validTo: string | null
  appliesOnline: boolean
  /** Nivel del Club declarado para esta promoción. */
  clubLevel?: string | null
  /** Se usa con un folio (cupón) que se escribe al pagar. */
  requiresCode?: boolean
  /** null si el catálogo omite el requisito de cuenta. */
  requiresClubAccount?: boolean | null
  /** Funciones en las que puede aplicar. Si no llega, la interfaz no la descarta. */
  eligibility?: PromotionEligibility | null
}

/** Un campo en `null` significa "sin restricción". */
export interface PromotionEligibility {
  /** 0 es domingo y 6 es sábado, según la fecha de negocio de la función. */
  weekdays: number[] | null
  roomTypes: string[] | null
  projections: string[] | null
  /** Hora local del complejo (HH:MM); la función debe iniciar antes. */
  startsBefore: string | null
}

/* Dulcería: reglas de personalización como en la base de datos (mínimo, máximo y opciones). */

export interface ModifierOption {
  id: Id
  name: string
  extraCents: Cents
  extraCentsByOption?: Record<Id, Cents>
  isDefault: boolean
  available: boolean
  /** Ícono de la opción (modificador_opcion.imagen_url); sin él solo se muestra el nombre. */
  imageUrl?: string | null
  /** Capacidad que se muestra junto al nombre del tamaño, si se conoce. */
  capacityLabel?: string
}
export interface ModifierRule {
  id: Id
  title: string
  groupKey?: string
  /** La regla se ofrece cuando está elegido alguno de estos tamaños. */
  appliesToSizes?: Id[]
  kind: 'size' | 'flavor' | 'extra' | 'choice' | (string & {})
  min: number
  max: number
  /** Permite repartir la porción entre opciones, por ejemplo dos sabores al 50 %. */
  allowSplit: boolean
  /** Reparte la porción proporcionalmente sin cambiar la estrategia de precio. */
  portionSplit?: boolean
  /** Máximo que depende de una opción elegida en otra regla, por ejemplo el tamaño de palomitas. */
  maxByOption?: Record<Id, number>
  /** Cobra una sola vez la opción más cara del grupo, como los sabores de palomitas. */
  chargeHighest?: boolean
  /** Selección incluida que se conserva en el pedido y no requiere un control. */
  fixedSelection?: boolean
  options: ModifierOption[]
}
export interface Product {
  id: Id
  name: string
  description: string
  category: Labeled
  structure: 'simple' | 'compound' | 'combo' | (string & {})
  basePriceCents: Cents
  /** Imagen del producto (URL absoluta https); sin ella se dibuja una tarjeta con la inicial. */
  imageUrl?: string | null
  available: boolean
  /** Exige folio de boletos vigente al comprar en línea. */
  requiresTicketCode: boolean
  rules: ModifierRule[]
}

/** Selección del cliente: solo identificadores. El precio lo calcula el servidor. */
export interface ItemSelection {
  productId: Id
  quantity: number
  choices: { ruleId: Id; optionIds: Id[] }[]
}

export interface TicketCodeGrant {
  grant: string
  ticketCode: string
  complexId: Id
  movieTitle: string
  startsAt: Date
  endsAt: Date
}

export interface QuoteRequest {
  complexId: Id
  holdId: Id | null
  ticketCodeGrant: string | null
  tickets: { seatId: Id; ticketTypeId: Id }[]
  items: ItemSelection[]
  pickup: 'before' | 'during' | null
  /** Promociones elegidas, en el orden en que se agregaron; cada una toma los primeros asientos libres. */
  promotions?: PromotionPick[]
  /** Folios (cupones) escritos por el cliente. */
  codes?: string[]
  /** Credencial de la tarjeta Mastercard validada para sus promociones (nunca el número). */
  cardToken?: string | null
}

export interface PromotionPick {
  id: Id
  quantity: number
}

/**
 * Una promoción en la compra, como la evaluó el servidor: `available` se puede agregar, `applied` ya descuenta y
 * `blocked` no se puede usar (`reason` dice por qué). `seatsPerUse`: asientos que toma cada uso (0: toda la compra).
 */
export interface QuotePromotion {
  id: Id
  title: string
  tag: string
  description: string
  conditions: string
  clubLevel: string | null
  appliesTo: 'tickets' | 'food' | 'both'
  seatsPerUse: number
  quantity: number
  max: number
  /** Usos que le quedan al cliente en el periodo; null si no tiene cupo. */
  available: number | null
  status: 'available' | 'applied' | 'blocked'
  reason: string | null
  discountCents: Cents
  /** Asientos que tomó la promoción, en el orden en que se eligieron. */
  seatIds: Id[]
  requiresCode: boolean
  requiresCard: boolean
}

/** Resultado de un folio escrito. */
export interface CodeResult {
  code: string
  valid: boolean
  reason: string | null
}

export interface QuoteLine {
  kind: 'ticket' | 'product'
  description: string
  detail: string
  quantity: number
  unitCents: Cents
  totalCents: Cents
  /** Boletos: asiento (para pagar ese boleto con puntos) y su cargo adicional (lentes 3D). */
  seatId?: Id
  extraCents?: Cents
  serviceFeeCents?: Cents
  /** Descuento de promociones de este boleto (un boleto gratis por promoción lo tiene completo). */
  discountCents?: Cents
}

export interface Quote {
  id: Id
  lines: QuoteLine[]
  subtotalCents: Cents
  discountCents: Cents
  serviceFeeCents: Cents
  /** Cargos adicionales de los boletos (lentes 3D), ya sumados en `totalCents`. */
  extraFeeCents: Cents
  extraFeeLabel: string | null
  totalCents: Cents
  /** Promociones que se pueden aplicar a esta compra; su descuento ya está restado en `totalCents` (`discountCents`). */
  promotions: QuotePromotion[]
  /** Parte de `discountCents` que corresponde a los alimentos. */
  foodDiscountCents: Cents
  /** Hay promociones que no se combinan con las elegidas. */
  promotionsConflict: boolean
  codes: CodeResult[]
  /** Terminación de la tarjeta Mastercard validada. */
  cardLast4: string | null
  expiresAt: Date
}

/**
 * Puntos del Club para pagar parte de la compra: boletos con sus cargos y una parte de los alimentos.
 */
export interface PointsUse {
  seatIds: Id[]
  foodCents: Cents
}

export interface Customer {
  firstName: string
  lastName: string
  email: string
}

export type PurchaseStatus = 'payment-pending' | 'confirmed' | 'payment-failed' | 'refund-pending' | 'refunded' | 'cancelled'

export interface Purchase {
  id: Id
  status: PurchaseStatus
  createdAt: Date
  complex: { id: Id; name: string }
  /** Solo las compras con boletos tienen folio. */
  ticketCode: string | null
  /** Credencial del QR. Distinta del folio. */
  admissionToken: string | null
  screening: {
    id: Id
    movieTitle: string
    rating: string
    startsAt: Date
    room: string
    roomType: string
    projection: string
    language: string
  } | null
  /** `extraCents`/`extraLabel`: cargo adicional del boleto (lentes 3D). */
  tickets: { seatLabel: string; ticketType: string; priceCents: Cents; extraCents: Cents; extraLabel: string | null }[]
  items: { name: string; detail: string; quantity: number; totalCents: Cents }[]
  pickup: 'before' | 'during' | null
  /** Folio de los boletos al que se vinculan estos alimentos. */
  linkedTicketCode: string | null
  totals: { subtotalCents: Cents; discountCents: Cents; serviceFeeCents: Cents; extraFeeCents: Cents; totalCents: Cents }
  promotionTitle: string | null
  /** Promociones aplicadas con su descuento; la suma es `totals.discountCents`. */
  promotions: { title: string; quantity: number; discountCents: Cents }[]
  /** Pagada con puntos del Club. */
  paidWithPoints: boolean
  /** Puntos con que se pagó la compra, toda o una parte (1 punto = $1, en centavos). */
  pointsRedeemedCents: Cents
  /** Puntos que la compra abonó al socio (1 punto = $1, en centavos). */
  pointsEarnedCents: Cents
  cancellation: { allowed: boolean; until: Date | null; reason: string | null }
  refund: { status: 'none' | 'requested' | 'processing' | 'completed' | 'failed'; amountCents: Cents }
  payment: { kind: 'none' } | { kind: 'redirect'; url: string }
}

/** Alta en Club con el código recibido por correo (tabla cuenta_club). */
export interface Registration {
  email: string
  code: string
  /** Usuario Club; si falta, se genera a partir del correo. */
  username?: string
  firstName: string
  lastName: string
  /** Fecha AAAA-MM-DD. */
  birthDate: string
  /* Datos de la tarjeta digital. `cuenta_club` tiene columnas para ellos, pero `/auth/registro` todavía no los recibe. */
  gender?: 'Hombre' | 'Mujer' | 'Prefiero no responder'
  postalCode?: string
  /** Celular a 10 dígitos. */
  phone?: string
}

/** Vincular una tarjeta física a una cuenta digital con el código recibido por correo. */
export interface CardLink {
  email: string
  code: string
  cardNumber: string
  firstName: string
  lastName: string
  birthDate: string
}

export interface Session {
  kind: 'guest' | 'customer'
  email: string | null
  displayName: string | null
  csrfToken: string | null
}

export interface ClubLevel {
  code: string
  name: string
  /** Visitas en el semestre a partir de las cuales se alcanza el nivel. */
  minVisits: number
  /** Parte de cada compra que se abona en puntos. */
  pointsPercent: number
  benefits: string[]
}

/** Beneficio del Club para las tarjetas del menú y la página del Club. `icon` es el nombre de un ícono de la interfaz. */
export interface ClubBenefit {
  id: string
  title: string
  text: string
  icon: string
}

/** Fila de la tabla de beneficios: por nivel (mismo orden que `levels`), incluido (`true`), no (`false`) o un texto. */
export interface ClubPerk {
  title: string
  text: string
  values: (boolean | string)[]
}

export interface ClubProgram {
  /** Ordenados del nivel de entrada al más alto. */
  levels: ClubLevel[]
  benefits: ClubBenefit[]
  /** Tabla de beneficios por nivel, en grupos («Todos los días», «Especiales por día»…). */
  perks: { title: string; rows: ClubPerk[] }[]
  /** Reglas para subir o mantener el nivel. */
  levelRules: string[]
  faq: FaqItem[]
}

export interface ClubMembership {
  /** Número de la tarjeta Club. */
  memberNumber: string
  username: string
  email: string
  firstName: string
  lastName: string
  gender?: string | null
  postalCode?: string | null
  phone?: string | null
  levelName: string
  pointsPercent: number
  /** Visitas del semestre en curso. */
  visits: number
  /** Siguiente nivel y visitas que pide; `null` en el nivel más alto. */
  nextLevel: { name: string; minVisits: number } | null
  /** Un punto equivale a un peso: el saldo se expresa en centavos para no redondear. */
  pointsBalanceCents: Cents
  /** Fecha AAAA-MM-DD en que vencen los puntos. */
  pointsExpireOn: string | null
  /** Positivo: puntos ganados; negativo: puntos usados. El más reciente primero. */
  movements: { purchaseId: Id; at: Date; description: string; pointsCents: Cents }[]
}

export interface ClubMemberBenefit {
  code: string
  name: string
  conditions: string
  requiresClubAccount: boolean
}

export interface HomeContent {
  featuredMovieIds: Id[]
  highlights: { id: Id; title: string; text: string; ctaLabel: string; ctaPath: string; tone: string }[]
}

export interface InfoPage {
  slug: string
  title: string
  paragraphs: string[]
}

export interface FaqItem {
  question: string
  answer: string
}
