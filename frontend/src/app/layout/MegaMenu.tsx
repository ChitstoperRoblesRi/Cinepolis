/**
 * Navegación principal con paneles de destacados, como el sitio oficial y el prototipo de Figma.
 * Cada sección es un enlace normal; el panel se abre al pasar el cursor (con una pausa corta para no
 * abrirse al cruzar el encabezado), al enfocar con teclado o con el botón de flecha, que también sirve en pantallas táctiles.
 * Esc lo cierra y regresa el foco al botón.
 */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation } from 'react-router'
import {
  ArrowRight, BadgePercent, Cake, ChevronDown, ChevronLeft, ChevronRight, Clapperboard, CupSoda, Glasses, Mail, Music, Popcorn, Sofa, Sparkles, Ticket, Users,
  type LucideIcon
} from 'lucide-react'
import PosterArt from '@/shared/ui/PosterArt'
import { ProductArt } from '@/features/food/ProductGrid'
import { fromPriceCents } from '@/features/food/selection'
import { useActiveOrder } from '@/features/checkout/activeOrder'
import { formatMoney } from '@/shared/lib/money'
import { formatDate } from '@/shared/lib/datetime'
import type { Product } from '@/domain/models'
import { useClubProgram, useMovies, useProducts, usePromotions, useUpcomingMovies } from '@/app/queries'
import { useAppStore } from '@/app/stores/app'
import { STAGE_LABELS } from '@/domain/labels'
import { cx } from '@/shared/lib/cx'
import styles from './MegaMenu.module.css'

type Section = 'cartelera' | 'dulceria' | 'promociones' | 'club'

/** Mismo orden que cinepolis.com. Ayuda está en el pie de página y en el menú del celular. */
export const MAIN_NAV: { key: Section | null; to: string; label: string }[] = [
  { key: 'cartelera', to: '/cartelera', label: 'Películas' },
  { key: 'dulceria', to: '/dulceria', label: 'Alimentos' },
  { key: 'club', to: '/club', label: 'Club Cinépolis' },
  { key: 'promociones', to: '/promociones', label: 'Promos' },
  { key: null, to: '/especiales', label: 'Especiales' },
  { key: null, to: '/coleccionables', label: 'Coleccionables' }
]

/** Categorías de respaldo mientras no llega el menú del cine. */
const FOOD_CATEGORIES = [
  { code: 'combos', name: 'Combos' }, { code: 'palomitas', name: 'Palomitas' }, { code: 'bebidas', name: 'Bebidas' },
  { code: 'alimentos', name: 'Alimentos' }, { code: 'dulces', name: 'Dulces' }, { code: 'promocionales', name: 'Promocionales' }
]

const OPEN_DELAY = 140
const CLOSE_DELAY = 220

export default function MegaMenu() {
  const [open, setOpen] = useState<Section | null>(null)
  const timer = useRef(0)
  const triggers = useRef<Partial<Record<Section, HTMLButtonElement | null>>>({})
  const panelId = useId()
  const location = useLocation()

  // Al cambiar de página el panel se cierra (se ajusta durante el render, sin efecto).
  const [path, setPath] = useState(location.pathname + location.search)
  if (path !== location.pathname + location.search) {
    setPath(location.pathname + location.search)
    setOpen(null)
  }

  // El panel conserva la última sección mientras se desvanece al cerrar.
  const [shown, setShown] = useState<Section | null>(null)
  if (open && open !== shown) setShown(open)

  const later = (action: () => void, delay: number) => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(action, delay)
  }
  useEffect(() => () => window.clearTimeout(timer.current), [])

  function close(returnFocus = false) {
    window.clearTimeout(timer.current)
    if (returnFocus && open) triggers.current[open]?.focus()
    setOpen(null)
  }

  return (
    <div className={styles.menu} onMouseLeave={() => later(() => setOpen(null), CLOSE_DELAY)} onMouseEnter={() => window.clearTimeout(timer.current)}
      onKeyDown={event => { if (event.key === 'Escape') close(true) }}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) close() }}>
      <nav className={styles.nav} aria-label="Principal">
        {MAIN_NAV.map(item => (
          <span key={item.to} className={styles.item}
            onMouseEnter={() => later(() => setOpen(item.key), open ? 0 : OPEN_DELAY)}>
            <NavLink to={item.to} className={cx(styles.link, item.key && open === item.key && styles.hot)}>{item.label}</NavLink>
            {item.key && (
              <button type="button" ref={element => { triggers.current[item.key!] = element }} className={styles.toggle}
                aria-expanded={open === item.key} aria-controls={panelId} aria-label={`Destacados de ${item.label}`}
                onClick={() => setOpen(open === item.key ? null : item.key)}>
                <ChevronDown size={16} aria-hidden="true" />
              </button>
            )}
          </span>
        ))}
      </nav>
      {/* Fondo oscurecido bajo el encabezado: al pasar el cursor o hacer clic encima, el panel se cierra. */}
      <div className={cx(styles.backdrop, open && styles.visible)} aria-hidden="true"
        onMouseEnter={() => later(() => setOpen(null), CLOSE_DELAY)} onClick={() => close()} />
      <div id={panelId} className={cx(styles.panel, open && styles.visible)} data-open={open || undefined} inert={!open} aria-hidden={!open}>
        {/* La clave vuelve a montar el contenido al cambiar de sección, para repetir la entrada escalonada. */}
        {shown && <div key={shown} className={`container wide ${styles.inner}`}><Panel section={shown} onClose={() => close()} /></div>}
      </div>
    </div>
  )
}

function Panel({ section, onClose }: { section: Section; onClose: () => void }) {
  if (section === 'cartelera') return <MoviesPanel />
  if (section === 'dulceria') return <FoodPanel />
  if (section === 'promociones') return <PromotionsPanel />
  return <ClubPanel onClose={onClose} />
}

function Footer({ to, label }: { to: string; label: string }) {
  return (
    <div className={styles.footer}>
      <Link to={to} className={styles.cta}>{label} <ArrowRight size={16} aria-hidden="true" /></Link>
    </div>
  )
}

function MoviesPanel() {
  const selectedComplexIds = useAppStore(state => state.selectedComplexIds)
  const [tab, setTab] = useState<'showing' | 'coming'>('showing')
  const showing = useMovies(selectedComplexIds)
  const coming = useUpcomingMovies()
  const movies = tab === 'coming' ? coming : showing
  const list = (movies.data ?? []).filter(movie => tab === 'coming' || movie.stage !== 'coming-soon').slice(0, 6)
  return (
    <>
      <div className={styles.tabs} role="group" aria-label="Películas">
        <button type="button" aria-pressed={tab === 'showing'} onClick={() => setTab('showing')}>Destacadas</button>
        <button type="button" aria-pressed={tab === 'coming'} onClick={() => setTab('coming')}>Próximamente</button>
      </div>
      <Cards>
        {list.map(movie => (
          <Link key={movie.id} to={`/peliculas/${movie.slug}`} className={styles.movie}>
            <PosterArt title={movie.title} accent={movie.accent} rating={movie.rating.code} src={movie.posterUrl} decorative />
            <strong>{movie.title}</strong>
            <small>{tab === 'coming' ? (movie.releaseDate ? `Estreno: ${formatDate(movie.releaseDate, 'short')}` : 'Fecha por confirmar') : movie.isSpecialEvent ? 'Evento especial' : STAGE_LABELS[movie.stage]}</small>
          </Link>
        ))}
        {!movies.isPending && !list.length && <p className="muted">No hay películas en esta sección.</p>}
      </Cards>
      {tab === 'coming' ? <Footer to="/proximamente" label="Ver todos los próximos estrenos" /> : <Footer to="/cartelera" label="Explorar películas" />}
    </>
  )
}

/**
 * Dulcería del cine elegido (o el de los boletos del carrito): un producto destacado por categoría, con la
 * imagen de ese catálogo, y debajo las categorías. Un cine VIP muestra su propio catálogo.
 */
function FoodPanel() {
  const order = useActiveOrder()
  const complexId = useAppStore(state => order?.complexId ?? state.primaryComplex?.id ?? null)
  const products = useProducts(complexId)
  const seen = new Map<string, string>()
  const featured: Product[] = []
  for (const product of products.data ?? []) {
    if (!seen.has(product.category.code)) {
      seen.set(product.category.code, product.category.name)
      const pick = (products.data ?? []).find(item => item.category.code === product.category.code && item.available && item.imageUrl)
      if (pick && featured.length < 6) featured.push(pick)
    }
  }
  const categories = seen.size ? [...seen].map(([code, name]) => ({ code, name })) : FOOD_CATEGORIES
  return (
    <>
      {featured.length > 0 && (
        <Cards>
          {featured.map(product => (
            <Link key={product.id} to={`/dulceria?categoria=${product.category.code}`} className={styles.movie}>
              <ProductArt product={product} className={styles.productArt} />
              <strong>{product.name}</strong>
              <small>{product.category.name} · desde {formatMoney(fromPriceCents(product))}</small>
            </Link>
          ))}
        </Cards>
      )}
      <div className={styles.chips}>
        {categories.map(category => (
          <Link key={category.code} to={`/dulceria?categoria=${category.code}`} className={styles.chip}>{category.name}</Link>
        ))}
      </div>
      <Footer to="/dulceria" label="Ir a la dulcería" />
    </>
  )
}

function PromotionsPanel() {
  const promotions = usePromotions()
  return (
    <>
      <Cards>
        {(promotions.data ?? []).slice(0, 4).map(promotion => (
          <Link key={promotion.id} to="/promociones" className={styles.promo}>
            <span className="badge">{promotion.tag}</span>
            <strong>{promotion.title}</strong>
            <small>{promotion.description}</small>
          </Link>
        ))}
      </Cards>
      <Footer to="/promociones" label="Ver todas las promociones" />
    </>
  )
}

const BENEFIT_ICONS: Record<string, LucideIcon> = {
  points: BadgePercent, queue: Users, popcorn: Popcorn, cake: Cake, ticket: Ticket, refill: CupSoda,
  glasses: Glasses, vip: Sofa, music: Music, mail: Mail, premiere: Clapperboard
}

/** Beneficios del Club en un carrusel horizontal (flechas o desplazamiento), como el menú de cinepolis.com. */
function ClubPanel({ onClose }: { onClose: () => void }) {
  const program = useClubProgram()
  const track = useRef<HTMLDivElement>(null)
  const scroll = (direction: 1 | -1) => track.current?.scrollBy({ left: direction * track.current.clientWidth * .8, behavior: 'smooth' })
  return (
    <>
      <div className={styles.clubHead}>
        <span className={styles.clubTitle}>Club Cinépolis®</span>
        <span className={styles.arrows}>
          <button type="button" className={styles.arrow} aria-label="Beneficios anteriores" onClick={() => scroll(-1)}><ChevronLeft size={18} /></button>
          <button type="button" className={styles.arrow} aria-label="Más beneficios" onClick={() => scroll(1)}><ChevronRight size={18} /></button>
        </span>
      </div>
      <div ref={track} className={styles.benefits}>
        {(program.data?.benefits ?? []).map(benefit => {
          const Icon = BENEFIT_ICONS[benefit.icon] ?? Sparkles
          return (
            <Link key={benefit.id} to="/club#beneficios" className={styles.benefit} onClick={onClose}>
              <span className={styles.benefitArt} aria-hidden="true"><Icon size={54} strokeWidth={1.4} /></span>
              <span className={styles.benefitCopy}>
                <strong>{benefit.title}</strong>
                <small>{benefit.text}</small>
              </span>
            </Link>
          )
        })}
      </div>
      <Footer to="/club" label="Conocer el Club" />
    </>
  )
}

function Cards({ children }: { children: ReactNode }) {
  return <div className={styles.cards}>{children}</div>
}
