/**
 * Contenido editorial. La API del equipo aún no publica inicio, promociones, páginas, preguntas frecuentes
 * ni el catálogo de niveles del Club, así que se sirve desde aquí. Los textos describen lo que la API hace hoy
 * (apartado de 7 minutos, dulcería sin folio, sin cancelación en línea). Cuando existan los endpoints, solo cambia este archivo.
 */
import type { Banner, ClubBenefit, ClubLevel, ClubProgram, FaqItem, HomeContent, InfoPage, Promotion } from '@/domain/models'
import { dateInZone } from '@/shared/lib/datetime'

export const HIGHLIGHTS: HomeContent['highlights'] = [
  { id: 'h-promos', title: 'Promociones en taquilla', text: 'Consulta las promociones vigentes de tu cine.', ctaLabel: 'Ver promociones', ctaPath: '/promociones', tone: 'blue' },
  { id: 'h-dulceria', title: 'Pide tu dulcería en línea', text: 'Elige tu cine, arma tu pedido y recógelo en el mostrador.', ctaLabel: 'Ir a dulcería', ctaPath: '/dulceria', tone: 'violet' },
  { id: 'h-club', title: 'Club Cinépolis', text: 'Acumula puntos en cada compra con tu cuenta.', ctaLabel: 'Conocer el Club', ctaPath: '/club', tone: 'cyan' }
]

/**
 * Anuncios fijos del carrusel, provisionales: se muestran mientras la base no tenga anuncios vigentes en `banner_promo`.
 * Cuando el administrador los dé de alta, el carrusel usa los de la base y estos dejan de aparecer.
 */
export const FIXED_BANNERS: Banner[] = [
  {
    id: 'fijo-dulceria', title: 'Pide tu dulcería antes de llegar', href: '/dulceria', imageUrl: null,
    text: 'Arma tu combo en línea y recógelo en el mostrador con el código QR de tu compra.', ctaLabel: 'Ir a dulcería',
    artUrl: 'https://foods-static-content.cinepolis.com/redesign/MX/menus/tradicional/combo_clasico_promotional.png'
  },
  {
    id: 'fijo-martes', title: '2×1 los martes', href: '/promociones', imageUrl: null,
    text: 'Dos boletos al precio de uno en salas tradicionales. Válido en taquilla.', ctaLabel: 'Ver promociones'
  },
  {
    id: 'fijo-club', title: 'Club Cinépolis', href: '/club', imageUrl: null,
    text: 'Acumula puntos en cada compra y úsalos para pagar boletos y alimentos.', ctaLabel: 'Conocer el Club'
  },
  {
    id: 'fijo-proximamente', title: 'Lo que viene a tus cines', href: '/proximamente', imageUrl: null,
    text: 'Estrenos, reestrenos, eventos y festivales de los próximos meses.', ctaLabel: 'Ver próximamente'
  }
]

/**
 * Programa del Club, redactado a partir de la página pública de Club Cinépolis (proyecto universitario, sin relación
 * comercial). La tabla `nivel_club` tiene los valores reales de visitas y puntos, pero la API solo publica el nivel del
 * socio y el siguiente (`/club/perfil`); esos sí vienen de la base. Los beneficios distintos de los puntos son informativos.
 */
export const CLUB_LEVELS: ClubLevel[] = [
  {
    code: 'fan', name: 'Fan', minVisits: 0, pointsPercent: 5,
    benefits: ['Acumulas el 5 % de cada compra en puntos.', 'Al afiliarte recibes un regalo de bienvenida en tu correo.']
  },
  {
    code: 'fanatico', name: 'Fanático', minVisits: 12, pointsPercent: 10,
    benefits: [
      'Acumulas el 10 % de cada compra en puntos.',
      'Entradas a precio especial en 3D, Macro XE, 4DX, Pluus y Sala Junior.',
      'Descuento en el refill de palomitas grandes o jumbo y de refresco grande.'
    ]
  },
  {
    code: 'super-fanatico', name: 'Súper Fanático', minVisits: 24, pointsPercent: 10,
    benefits: ['Acumulas el 10 % de cada compra en puntos.', 'Entradas a salas VIP a precio especial y descuentos en combos VIP.']
  }
]

export const CLUB_BENEFITS: ClubBenefit[] = [
  { id: 'puntos', title: 'Acumula puntos', text: 'Hasta el 10 % de tus compras regresa en puntos. Un punto vale un peso.', icon: 'points' },
  { id: 'cinefila', title: 'Cinefila', text: 'Fila preferencial en la dulcería para Fanáticos y Súper Fanáticos.', icon: 'queue' },
  { id: 'lunes', title: 'Combo Lunes', text: 'Dos entradas, palomitas jumbo de mantequilla y refresco jumbo a precio especial.', icon: 'popcorn' },
  { id: 'cumple', title: 'Cumpleaños', text: '2×1 en entradas, palomitas de mantequilla y refresco grande todo el mes.', icon: 'cake' },
  { id: 'martes', title: 'Martes 2×1', text: 'Dos entradas por una en todos los formatos: Macro XE, IMAX, 4DX, VIP y más.', icon: 'ticket' },
  { id: 'refill', title: 'Refill Fanático', text: 'Precio especial al rellenar palomitas y refresco.', icon: 'refill' },
  { id: 'entradas', title: 'Entradas a precio especial', text: 'Hasta 12 por semestre en 3D, 2D y VIP, según tu nivel.', icon: 'glasses' },
  { id: 'vip', title: 'VIP a $110', text: 'Cuatro entradas al mes en salas VIP para Súper Fanáticos, más descuento en combos VIP.', icon: 'vip' },
  { id: 'quecine', title: '+QueCine', text: 'Descuentos para conciertos, eventos deportivos y culturales.', icon: 'music' },
  { id: 'retos', title: 'Promociones personalizadas', text: 'Retos por correo para ganar puntos y descuentos especiales.', icon: 'mail' },
  { id: 'premieres', title: 'Premieres y eventos', text: 'Pases dobles para estrenos, trivias y eventos especiales del mundo del cine.', icon: 'premiere' }
]

export const CLUB_PERKS: ClubProgram['perks'] = [
  {
    title: 'Todos los días',
    rows: [
      { title: 'Acumula puntos en todas tus compras', text: '1 punto = $1. Cámbialos por boletos o alimentos.', values: ['5 %', '10 %', '10 %'] },
      { title: 'Regalo de bienvenida', text: 'Una sorpresa en tu correo al afiliarte.', values: [true, false, false] },
      { title: '2×1 en el mes de tu cumpleaños', text: 'En entradas, palomitas de mantequilla y refresco grande.', values: [true, true, true] },
      { title: 'Promociones personalizadas', text: 'Retos por correo para ganar puntos y descuentos.', values: [true, true, true] },
      { title: 'Precio especial en +QueCine', text: 'Conciertos, eventos deportivos y culturales.', values: [true, true, true] },
      { title: 'Cinefila', text: 'Fila preferencial en la dulcería.', values: [false, true, true] },
      { title: 'Refill Fanático', text: 'Precio especial en palomitas y refresco.', values: [false, true, true] },
      { title: 'Entradas a precio especial', text: 'En formatos como 3D, 2D y VIP, por semestre.', values: [false, '6 entradas', '12 entradas'] },
      { title: '4 entradas al mes por $110 en VIP', text: 'Y descuento en combos VIP.', values: [false, false, true] }
    ]
  },
  {
    title: 'Especiales por día',
    rows: [
      { title: 'Combo Lunes', text: 'Dos entradas, palomitas jumbo de mantequilla y refresco jumbo. Formatos y cines participantes.', values: [true, true, true] },
      { title: 'Martes 2×1 en todos los formatos', text: 'Macro XE, IMAX, 4DX, VIP y más.', values: [true, true, true] }
    ]
  },
  {
    title: 'Experiencias especiales',
    rows: [
      { title: 'Invitaciones a premieres', text: 'Pases dobles para ver los estrenos antes que nadie.', values: [true, true, true] },
      { title: 'Promociones exclusivas', text: 'Trivias y dinámicas para ganar viajes y premios.', values: [true, true, true] },
      { title: 'Eventos especiales', text: 'Pases dobles por correo para eventos del mundo del cine.', values: [true, true, true] }
    ]
  }
]

export const CLUB_LEVEL_RULES = [
  'Si alcanzas un nivel antes de que termine el semestre, disfrutas sus beneficios desde ese momento, el resto del semestre y todo el siguiente.',
  'El cambio de nivel se aplica en automático 24 horas después de cumplir las visitas. Los semestres son de enero a junio y de julio a diciembre.',
  'Al empezar un semestre nuevo, necesitas volver a sumar las visitas para mantener o subir de nivel.'
]

export const CLUB_FAQ: FaqItem[] = [
  { question: '¿Cómo obtengo mi Club Cinépolis digital?', answer: 'Toca el ícono de usuario, elige «Crea tu cuenta» y escribe tu correo. Te enviamos un código de 6 dígitos; después eliges tarjeta digital y completas tus datos.' },
  { question: 'Si me digitalizo, ¿pierdo mi nivel, puntos o visitas?', answer: 'No. Al vincular tu tarjeta física conservas tu nivel, tus puntos y tus visitas del semestre.' },
  { question: '¿Puedo seguir usando mi tarjeta física?', answer: 'Sí. La tarjeta física y la digital son la misma cuenta.' },
  { question: '¿Puedo usar mi Club en cuanto me registro?', answer: 'Sí. Con tu sesión iniciada, tus compras en línea ya acumulan puntos y visitas.' },
  { question: 'Perdí mi tarjeta, ¿cómo recupero mi Club?', answer: 'Inicia sesión con el correo de tu cuenta: tu tarjeta digital y su código QR están en Mi cuenta.' }
]

/** Informativas: `appliesOnline: false` evita que el flujo de compra las ofrezca, porque la API no las aplica. */
export function promotions(): Promotion[] {
  const validFrom = dateInZone(new Date())
  return [
    {
      id: 'promo-martes', title: '2×1 los martes', tag: 'Taquilla', appliesOnline: false, validFrom, validTo: null, eligibility: null,
      description: 'Dos boletos al precio de uno en salas tradicionales.',
      conditions: 'Válida en taquilla. Aún no se aplica en compras en línea.'
    },
    {
      id: 'promo-club', title: 'Puntos Club', tag: 'Club', appliesOnline: false, validFrom, validTo: null, eligibility: null,
      description: 'Inicia sesión antes de pagar y acumula puntos según tu nivel.',
      conditions: 'Los puntos se acreditan al confirmar la compra con la sesión iniciada.'
    }
  ]
}

export const PAGES: Record<string, Omit<InfoPage, 'slug'>> = {
  'terminos': { title: 'Términos de uso', paragraphs: ['Borrador. El texto definitivo lo proporcionará el área jurídica.'] },
  'privacidad': { title: 'Aviso de privacidad', paragraphs: ['Borrador. El aviso definitivo debe cumplir la Ley Federal de Protección de Datos Personales en Posesión de los Particulares vigente.'] },
  'facturacion': { title: 'Facturación', paragraphs: ['La facturación electrónica estará disponible cuando se integre el proveedor autorizado.'] },
  'contacto': { title: 'Contacto', paragraphs: ['Los medios de contacto se publicarán antes del lanzamiento.'] },
  'garantia': { title: 'Garantía de satisfacción', paragraphs: ['El registro de reclamaciones se habilitará cuando la API lo publique.'] }
}

export const FAQ: FaqItem[] = [
  { question: '¿Necesito boletos para pedir dulcería en línea?', answer: 'No. Elige tu cine, arma tu pedido y recógelo en el mostrador con tu folio.' },
  { question: '¿Dónde encuentro mi folio?', answer: 'En la confirmación de compra y en Mi cuenta, desde el mismo navegador o con tu sesión de Club.' },
  { question: '¿Puedo cancelar mi compra?', answer: 'Por ahora la cancelación se hace en taquilla.' },
  { question: '¿Cuánto tiempo tengo para pagar?', answer: 'Tus asientos quedan apartados 7 minutos. Si recargas la página o pierdes la conexión, tendrás que elegirlos de nuevo.' },
  { question: '¿Cómo acumulo puntos Club?', answer: 'Inicia sesión en Mi cuenta antes de pagar. Los puntos se acreditan al confirmar la compra.' },
  { question: '¿Puedo pagar con mis puntos?', answer: 'Sí, con la sesión iniciada y si tu saldo vigente cubre el total. Un punto vale $1.' }
]
