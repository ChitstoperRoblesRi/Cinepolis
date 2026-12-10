/**
 * Contratos JSON de la API del equipo (ASP.NET Core, camelCase). Copiados de `frontend/src/types/cinepolis.ts`
 * del frontend anterior; los nombres siguen a los DTO de `backend/Cinepolis.Application`.
 */
export interface FiltrosCartelera {
  complejoId?: number | null
  fecha?: string | null
  formato?: string | null
  idioma?: string | null
  clasificacion?: string | null
}

export interface FuncionDto {
  funcionId: number
  complejoId: number
  nombreComercial: string
  salaId: number
  nombreSala: string
  idioma: string
  horaTermino: string
  esPreventa: boolean
}

export interface HorarioDto {
  fecha: string
  horaInicio: string
  funciones: FuncionDto[]
}

export interface FormatoDto {
  tipoSala: string
  nombreFormato: string
  horarios: HorarioDto[]
}

export interface CarteleraDto {
  genero: string
  duracionMin: number
  categoria: string
  bannerUrl: string | null
  trailerUrl: string | null
  peliculaId: number
  titulo: string
  clasificacion: string
  posterUrl: string | null
  formatos: FormatoDto[]
}

/** `GET /peliculas/proximamente`: todo el catálogo por estrenarse, sin filtro de cine. */
export interface ProximoEstrenoDto {
  peliculaId: number
  titulo: string
  clasificacion: string
  genero: string
  duracionMin: number
  sinopsis: string
  categoria: string
  esEspecial: boolean
  posterUrl: string | null
  bannerUrl: string | null
  trailerUrl: string | null
  /** Primera función programada (YYYY-MM-DD); null si aún no tiene funciones. */
  primeraFuncion: string | null
  preventa: boolean
}

/** `GET /contenido/banners`: anuncios vigentes del carrusel (tabla banner_promo). */
export interface BannerDto {
  bannerId: number
  titulo: string
  imagenUrl: string
  urlDestino: string
  fechaInicio: string
  fechaFin: string | null
}

/** `GET /contenido/promociones`: promociones vigentes de la tabla promocion (las da de alta gestión). */
export interface PromocionDto {
  promocionId: number
  nombrePromocion: string
  tipoPromocion: string
  descripcion: string | null
  restricciones: string | null
  fechaInicioVigencia: string
  fechaFinVigencia: string | null
  /** Nivel del Club declarado para esta promoción. */
  nivelClub: string | null
  requiereCuentaClub?: boolean | null
  aplicaTodos: boolean
  /** Falso: solo en taquilla. Las API anteriores no lo envían. */
  aplicaEnLinea?: boolean
  requiereFolio?: boolean
}

export interface PromocionElegida {
  promocionId: number
  cantidad: number
}

/** `POST /ordenes/promociones`: los asientos van en el orden en que se eligieron. */
export interface SolicitudPromociones {
  funcionId: number | null
  complejoId: number | null
  asientos: BoletoCompra[]
  productos: ProductoCompra[]
  promociones: PromocionElegida[]
  folios: string[]
  tarjetaPromocion: string | null
}

export interface PromocionEvaluada {
  promocionId: number
  nombre: string
  tipo: string
  descripcion: string | null
  restricciones: string | null
  nivelClub: string | null
  aplicaA: string
  beneficio: string | null
  valor: number | null
  requiereFolio: boolean
  requiereTarjeta: boolean
  porUso: number
  cantidad: number
  maximo: number
  disponibles: number | null
  estado: 'disponible' | 'aplicada' | 'bloqueada'
  motivo: string | null
  descuento: number
  asientos: number[]
  folioId: number | null
}

export interface CotizacionPromociones {
  promociones: PromocionEvaluada[]
  descuento: number
  descuentoDulceria: number
  descuentoAsientos: { asientoId: number; descuento: number }[]
  incompatibles: boolean
  folios: { codigo: string; valido: boolean; motivo: string | null; promocionId: number | null }[]
  tarjeta: string | null
}

export interface TarjetaValidada {
  credencial: string
  ultimos4: string
  marca: string
}

export interface DetallePeliculaDto {
  categoria?: string
  bannerUrl?: string | null
  directores: readonly string[]
  reparto: readonly string[]
  peliculaId: number
  titulo: string
  clasificacion: string
  sinopsis: string
  trailerUrl: string | null
  posterUrl: string | null
  genero: string
  duracionMin: number
  formatos: FormatoDto[]
}

export interface Opcion { opcionId: number; nombre: string; extra: number; precioVariante: number | null; imagenUrl?: string | null; disponible?: boolean; esPredeterminada?: boolean; extrasPorOpcion?: Record<string, number> | null }
export interface Regla { reglaId: number; titulo: string; grupoTitulo: string | null; tipoModificador: string; bloquePalomitas: number | null; saboresPalomitas?: boolean; maximosPorTamano?: Record<number, number> | null; min: number; max: number; opciones: Opcion[]; seleccionFija?: boolean; repartirPorcion?: boolean; tamanosAplicables?: number[] }
export interface ProductoDto {
  disponible?: boolean
  catalogoId: number | null
  precio: number | null
  reglas: Regla[]
  productoId: number
  categoriaId: number
  nombreProducto: string
  estructura: string
  descripcion: string | null
  imagenUrl: string | null
}

export interface CategoriaDulceriaDto {
  categoriaId: number
  nombreCategoria: string
  productos: ProductoDto[]
  combos: ProductoDto[]
}

export interface SalaLectura {
  salaId: number
  complejoId: number
  nombreSala: string
  tipoSala: string
  capacidadAsientos: number
}

export interface AsientoLectura {
  asientoId: number
  fila: string
  columna: number
  numero: string | null
  tipoAsiento: string
  esAccesible: boolean
  estado: string
  areaCategoryCode: string
}

export interface TarifaFuncion {
  cargo: number
  tipoBoletoId: number
  nombre: string
  areaCategoryCode: string
  precio: number
}

export interface MapaSala {
  tarifas: TarifaFuncion[]
  funcionId: number
  sala: SalaLectura
  asientos: AsientoLectura[]
  /** Cargo por boleto aparte del precio (lentes de una función 3D). Una API anterior no lo envía. */
  cargoExtra?: number
  conceptoExtra?: string | null
}

export interface CambioEstadoAsiento {
  funcionId: number
  asientoId: number
  estado: string
}

export interface SolicitarCodigo {
  correo: string
}

export interface Login {
  correo: string
  codigo: string
}

export interface Registro {
  correo: string
  codigo: string
  usuarioCc: string
  nombre: string
  apellidos: string
  fechaNacimiento: string | null
}

export interface CompraClub {
  folio: string
  titulo: string
  complejo: string
  horario: string
  total: number
  estado: string
  activa: boolean
}

export interface PerfilClub {
  visitasSemestreActual: number
  siguienteNivel: string | null
  metaVisitas: number | null
  socioId: number
  usuarioCc: string
  numeroTarjeta: string
  nombre: string
  apellidos: string
  correo: string
  genero?: string | null
  codigoPostal?: string | null
  telefono?: string | null
  puntosAcumulados: number
  puntosVencenFecha: string | null
  nivelId: number
  nombreNivel: string
  porcentajeAcumulacionPuntos: number
}

export interface BeneficioClub {
  codigo: string
  nombre: string
  condiciones: string
  requiereCuentaClub: boolean
}

export interface BoletoCompra {
  asientoId: number
  tipoBoletoId: number
}

export interface ProductoCompra {
  opciones?: number[]
  productoId: number
  cantidad: number
  catalogoId?: number | null
}

export interface LineaDulceria extends ProductoCompra {
  opciones: number[]
  clave: string; nombre: string; precio: number; producto: ProductoDto; combo: boolean; complejoId: number
}

export interface PagoCompra {
  aceptaTerminos: boolean
  tarjetaPagoUltimos4?: string
  nombre?: string
  correo?: string
  tarjetaClub?: string
  totalEsperado?: number
  formaPago: 'Tarjeta' | 'PayPal' | 'ClickToPay' | 'Aplazo' | 'Puntos'
  /** Pago parcial con puntos: boletos completos (por asiento) y una parte del importe de los alimentos. */
  puntosAsientos?: number[]
  puntosDulceria?: number
}

export interface Checkout {
  funcionId: number | null
  complejoId?: number
  tokenReserva: string | null
  asientos: BoletoCompra[]
  productos: ProductoCompra[]
  pago: PagoCompra
  promociones?: PromocionElegida[]
  folios?: string[]
  tarjetaPromocion?: string | null
}

export interface BoletoTicket {
  nombreComercial: string
  titulo: string
  horario: string
  nombreSala: string
  funcionId: number
  asientoId: number
  fila: string
  columna: number
  numero: string | null
  tipoBoleto: string
  precioUnitario: number
  cargoExtra?: number
  conceptoExtra?: string | null
}

export interface ProductoTicket {
  opciones: string[]
  productoId: number
  nombreProducto: string
  cantidad: number
  precioUnitario: number
}

export interface CabeceraTicket {
  folio: string
  estado: string
  fechaVenta: string
  formaPago: string
  cargoServicio: number
  importeTotal: number
  cargoExtraTotal?: number
  descuentoTotal?: number
}

export interface Ticket {
  orden: CabeceraTicket
  subtotalBoletos: number
  subtotalDulceria: number
  puntosAcreditados: number
  /** Puntos con que se pagó la compra (toda o una parte). */
  puntosCanjeados?: number
  boletos: BoletoTicket[]
  productos: ProductoTicket[]
  promociones?: { promocionId: number; nombre: string; cantidad: number; descuento: number }[]
}

export interface CiudadDto {
  ciudadId: number
  nombreCiudad: string
}

export interface ComplejoDto {
  complejoId: number
  ciudadId: number
  nombreComercial: string
  tipoComplejo: string
  direccion: string
  codigoPostal: string
  slug: string
  imagenUrl: string | null
}

export interface TicketDigital {
  folio: string
  qrPayload: string
  ticket: Ticket
  validacionQr: string
}

export interface RespuestaLogin {
  accessToken: string
  expiraUtc: string
}
