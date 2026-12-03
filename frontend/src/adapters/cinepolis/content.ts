/**
 * Contenido editorial. La API del equipo aún no publica inicio, promociones, páginas, preguntas frecuentes
 * ni el catálogo de niveles del Club, así que se sirve desde aquí. Los textos describen lo que la API hace hoy
 * (apartado de 7 minutos, dulcería sin folio, sin cancelación en línea). Cuando existan los endpoints, solo cambia este archivo.
 */
import type { Banner, ClubLevel, FaqItem, HomeContent, InfoPage, Promotion } from '@/domain/models'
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
 * Niveles de referencia del Club, inspirados en el programa de Cinépolis (proyecto universitario, sin relación comercial).
 * La tabla `nivel_club` tiene los valores reales, pero la API solo publica el nivel del socio y el siguiente
 * (`/club/perfil`); esos sí vienen de la base. Los beneficios distintos de los puntos son informativos.
 */
export const CLUB_LEVELS: ClubLevel[] = [
  {
    code: 'fan', name: 'Fan', minVisits: 0, pointsPercent: 5,
    benefits: ['Tarjeta digital gratuita', 'Acumulas 5 % de tus compras en puntos', 'Pagas boletos y dulcería con tus puntos']
  },
  {
    code: 'fanatico', name: 'Fanático', minVisits: 12, pointsPercent: 10,
    benefits: [
      'Acumulas 10 % de tus compras en puntos', 'Precio especial en 3D, Macro XE, 4DX y Sala Junior',
      'Descuentos en dulcería', '2×1 durante el mes de tu cumpleaños'
    ]
  },
  {
    code: 'super-fanatico', name: 'Súper Fanático', minVisits: 24, pointsPercent: 10,
    benefits: ['Todos los beneficios de Fanático', 'Precio especial en salas VIP', 'Descuentos en combos VIP']
  }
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
