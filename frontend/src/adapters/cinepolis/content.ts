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
 * comercial). Esta guía es pública. Mi cuenta consulta el perfil y los beneficios vigentes del socio en la API.
 */
export const CLUB_LEVELS: ClubLevel[] = [
  {
    code: 'fan', name: 'Fan', minVisits: 0, pointsPercent: 5,
    benefits: ['Acumulas el 5 % en puntos en compras participantes.', 'Al afiliarte por web o app recibes un 2×1 de bienvenida en 2D tradicional.']
  },
  {
    code: 'fanatico', name: 'Fanático', minVisits: 12, pointsPercent: 10,
    benefits: [
      'Acumulas el 10 % en puntos en compras participantes.',
      'Hasta 6 entradas a precio especial por semestre en formatos participantes.',
      'Descuento en el refill de palomitas grandes o jumbo y de refresco grande.'
    ]
  },
  {
    code: 'super-fanatico', name: 'Súper Fanático', minVisits: 24, pointsPercent: 10,
    benefits: ['Acumulas el 10 % en puntos en compras participantes.', 'Hasta 12 entradas a precio especial por semestre y beneficios VIP.']
  }
]

export const CLUB_BENEFITS: ClubBenefit[] = [
  { id: 'puntos', title: 'Acumula puntos', text: 'Hasta el 10 % de tus compras regresa en puntos. Un punto vale un peso.', icon: 'points' },
  { id: 'cinefila', title: 'Cinefila', text: 'Fila preferencial en la dulcería para Fanáticos y Súper Fanáticos.', icon: 'queue' },
  { id: 'lunes', title: 'Combo Lunes', text: 'Dos entradas, palomitas jumbo de mantequilla y dos refrescos jumbo a precio especial.', icon: 'popcorn' },
  { id: 'cumple', title: 'Cumpleaños', text: '2×1 en entradas y productos participantes de dulcería durante tu mes de cumpleaños.', icon: 'cake' },
  { id: 'martes', title: 'Martes 2×1', text: 'Dos entradas al precio de una en funciones y formatos participantes, con compra y función el mismo martes.', icon: 'ticket' },
  { id: 'refill', title: 'Refill Fanático', text: 'Precio especial al rellenar palomitas y refresco.', icon: 'refill' },
  { id: 'entradas', title: 'Entradas a precio especial', text: 'Hasta 6 por semestre para Fanáticos y hasta 12 para Súper Fanáticos, en formatos participantes.', icon: 'glasses' },
  { id: 'vip', title: 'Precio especial en VIP', text: 'Hasta cuatro entradas al mes para Súper Fanáticos en funciones VIP 2D y 3D. Consulta la vigencia.', icon: 'vip' },
  { id: 'quecine', title: '+QueCine', text: 'Descuentos para conciertos, eventos deportivos y culturales.', icon: 'music' },
  { id: 'retos', title: 'Promociones personalizadas', text: 'Retos por correo para ganar puntos y descuentos especiales.', icon: 'mail' },
  { id: 'premieres', title: 'Premieres y eventos', text: 'Pases dobles para estrenos, trivias y eventos especiales del mundo del cine.', icon: 'premiere' }
]

export const CLUB_PERKS: ClubProgram['perks'] = [
  {
    title: 'Todos los días',
    rows: [
      { title: 'Acumula puntos en compras participantes', text: '1 punto equivale a $1 al canjearlo en productos o servicios participantes.', values: ['5 %', '10 %', '10 %'] },
      { title: '2×1 de bienvenida', text: 'Un uso al registrarte por web o app, para dos entradas a una función tradicional 2D.', values: [true, false, false] },
      { title: '2×1 en el mes de tu cumpleaños', text: 'En entradas y productos participantes de dulcería.', values: [true, true, true] },
      { title: 'Promociones personalizadas', text: 'Retos por correo para ganar puntos y descuentos.', values: [true, true, true] },
      { title: 'Precio especial en +QueCine', text: 'Conciertos, eventos deportivos y culturales.', values: [true, true, true] },
      { title: 'Cinefila', text: 'Fila preferencial en la dulcería.', values: [false, true, true] },
      { title: 'Refill Fanático', text: 'Precio especial en palomitas y refresco.', values: [false, true, true] },
      { title: 'Entradas a precio especial', text: 'Por semestre en formatos tradicionales participantes y en VIP 2D.', values: [false, '6 entradas', '12 entradas'] },
      { title: 'Hasta 4 entradas al mes a precio especial en VIP', text: 'Para funciones VIP 2D y 3D participantes, según vigencia.', values: [false, false, true] }
    ]
  },
  {
    title: 'Especiales por día',
    rows: [
      { title: 'Combo Lunes', text: 'Dos entradas, palomitas jumbo de mantequilla y dos refrescos jumbo. Formatos y cines participantes.', values: [true, true, true] },
      { title: 'Martes 2×1', text: 'En funciones y formatos participantes. La compra y la función deben ser el mismo martes.', values: [true, true, true] }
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
  'Puedes sumar una visita por día. Los boletos que acumulan puntos cuentan en la fecha de la función y las compras de solo dulcería participante cuentan en la fecha de compra.',
  'El nivel se actualiza dentro de las 24 horas siguientes a cumplir las visitas. Se mantiene lo que resta del semestre y durante el siguiente.',
  'Los semestres van de enero a junio y de julio a diciembre.',
  'Al empezar un semestre nuevo, necesitas volver a sumar las visitas para mantener o subir de nivel.'
]

export const CLUB_FAQ: FaqItem[] = [
  { question: '¿Cómo obtengo mi Club Cinépolis digital?', answer: 'Toca el ícono de usuario, elige «Crea tu cuenta» y escribe tu correo. Te enviamos un código de 6 dígitos; después eliges tarjeta digital y completas tus datos.' },
  { question: 'Si me digitalizo, ¿pierdo mi nivel, puntos o visitas?', answer: 'No. Al vincular tu tarjeta física conservas tu nivel, tus puntos y tus visitas del semestre.' },
  { question: '¿Puedo seguir usando mi tarjeta física?', answer: 'Sí. La tarjeta física y la digital son la misma cuenta.' },
  { question: '¿Puedo usar mi Club en cuanto me registro?', answer: 'Sí. Inicia sesión para acumular puntos en compras participantes. Los boletos cuentan como visita el día de la función y la dulcería comprada por separado cuenta el día de la compra.' },
  { question: 'Perdí mi tarjeta, ¿cómo recupero mi Club?', answer: 'Inicia sesión con el correo de tu cuenta: tu tarjeta digital y su código QR están en Mi cuenta.' }
]

/**
 * Respaldo para una API sin `GET /contenido/promociones`. Informativa: `appliesOnline: false` evita que el flujo de
 * compra la ofrezca, porque la API no la aplica.
 */
export function promotions(): Promotion[] {
  const validFrom = dateInZone(new Date())
  return [
    {
      id: 'martes', title: '2×1 los martes', tag: 'Taquilla', appliesOnline: false, validFrom, validTo: null, eligibility: null,
      description: 'Dos boletos al precio de uno en salas tradicionales.',
      conditions: 'Válida en taquilla. Aún no se aplica en compras en línea.'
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
