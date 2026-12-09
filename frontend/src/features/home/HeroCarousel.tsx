/**
 * Portada: anuncios administrados en la base (banner_promo, tantos como estén vigentes) y las películas destacadas,
 * con cartel pequeño y, de fondo, el tráiler (pantallas anchas) o la imagen de la película (celular).
 * Sin tráiler ni imagen queda el fondo oscuro.
 * Como en el prototipo, la portada sube bajo el encabezado y la barra de cines, que se vuelven transparentes
 * mientras la portada está debajo (`html[data-over-hero]`).
 */
import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { Link } from 'react-router'
import { ChevronLeft, ChevronRight, ExternalLink, Pause, Play, Star, Ticket } from 'lucide-react'
import PosterArt from '@/shared/ui/PosterArt'
import QuickBuy from './QuickBuy'
import HeroMedia, { type VideoState } from './HeroMedia'
import TrailerDialog from '@/features/billboard/TrailerDialog'
import { appStore } from '@/app/stores/app'
import { STAGE_LABELS, durationLabel } from '@/domain/labels'
import type { Banner, Movie } from '@/domain/models'
import styles from './HeroCarousel.module.css'

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Alto del encabezado y la barra de cines (`[data-chrome]`), para que la portada suba bajo ellos,
 * y marca `<html>` mientras la portada sigue bajo el encabezado.
 */
function useUnderChrome(hero: RefObject<HTMLElement | null>) {
  const [chrome, setChrome] = useState(0)
  useEffect(() => {
    const parts = [...document.querySelectorAll<HTMLElement>('[data-chrome]')]
    const header = parts[0]
    const measure = () => setChrome(parts.reduce((sum, part) => sum + part.offsetHeight, 0))
    const update = () => {
      const bottom = hero.current?.getBoundingClientRect().bottom ?? 0
      document.documentElement.toggleAttribute('data-over-hero', bottom > (header?.offsetHeight ?? 0) + 8)
    }
    measure()
    update()
    const observer = new ResizeObserver(() => { measure(); update() })
    parts.forEach(part => observer.observe(part))
    window.addEventListener('scroll', update, { passive: true })
    return () => {
      observer.disconnect()
      window.removeEventListener('scroll', update)
      document.documentElement.removeAttribute('data-over-hero')
    }
  }, [hero])
  return chrome
}

const MAX_SLIDES = 8
const MIN_MOVIES = 4

/** Diapositiva: un anuncio administrado en la base (banner_promo) o una película destacada. */
type Slide = { kind: 'banner'; key: string; banner: Banner } | { kind: 'movie'; key: string; movie: Movie }

/** Tiempo de cada diapositiva; con el tráiler a la vista se deja más para que se alcance a ver. */
const SLIDE_MS = 8000
const VIDEO_SLIDE_MS = 25_000

export default function HeroCarousel({ movies, banners = [] }: { movies: Movie[]; banners?: Banner[] }) {
  const [index, setIndexState] = useState(0)
  const [buying, setBuying] = useState(false)
  const [trailer, setTrailer] = useState(false)
  const [video, setVideo] = useState<VideoState>('none')
  const [paused, setPaused] = useState(reducedMotion)
  const [brokenBanners, setBrokenBanners] = useState<Set<string>>(() => new Set())
  const hero = useRef<HTMLElement>(null)
  const chrome = useUnderChrome(hero)

  // Primero los anuncios (los decide el administrador, en el orden de la API) y después las películas, hasta
  // MAX_SLIDES diapositivas como el sitio oficial; los anuncios dejan lugar al menos para MIN_MOVIES películas.
  const shownMovies = movies.slice(0, Math.max(MIN_MOVIES, MAX_SLIDES - banners.length))
  const slides: Slide[] = [
    ...banners.filter(banner => !brokenBanners.has(banner.id)).slice(0, Math.max(0, MAX_SLIDES - shownMovies.length))
      .map((banner): Slide => ({ kind: 'banner', key: `b-${banner.id}`, banner })),
    ...shownMovies.map((movie): Slide => ({ kind: 'movie', key: `m-${movie.id}`, movie }))
  ]
  const count = slides.length
  const slide = slides[Math.min(index, count - 1)]
  const movie = slide?.kind === 'movie' ? slide.movie : null

  /** Cambiar de diapositiva cierra la compra rápida. */
  function setIndex(next: number) {
    setIndexState(next)
    setBuying(false)
    setVideo('none')
  }
  const go = (step: number) => setIndex((index + step + count) % count)

  // Avance automático, salvo en pausa, durante la compra rápida, con el tráiler abierto o con una sola diapositiva.
  // Mientras el tráiler de fondo carga se espera (el fondo se rinde a los 12 s); si se ve, la diapositiva dura más.
  useEffect(() => {
    if (paused || buying || trailer || count < 2 || video === 'loading') return
    const timer = window.setTimeout(() => {
      setIndexState(current => (current + 1) % count)
      setVideo('none')
    }, video === 'playing' ? VIDEO_SLIDE_MS : SLIDE_MS)
    return () => clearTimeout(timer)
  }, [paused, buying, trailer, count, index, video])

  // Sin cine elegido primero se pide el cine y luego se muestra la película.
  function buy() {
    if (!movie) return
    if (!appStore.getState().selectedComplexIds.length) appStore.getState().askForComplexes(`/peliculas/${movie.slug}`)
    else setBuying(!buying)
  }

  if (!slide) return null
  return (
    <>
      <section ref={hero} className={styles.hero} style={{ '--chrome': `${chrome}px` } as CSSProperties} aria-roledescription="carrusel" aria-label="Destacados">
        <div className={styles.backdrop} aria-hidden="true">
          {slide.kind === 'movie'
            ? <HeroMedia key={slide.key} movie={slide.movie} onVideo={setVideo} />
            : slide.banner.imageUrl
              ? <img key={slide.key} className={styles.media} src={slide.banner.imageUrl} alt="" decoding="async"
                onError={() => setBrokenBanners(previous => new Set(previous).add(slide.banner.id))} />
              : <div key={slide.key} className={styles.promoBackdrop} />}
        </div>
        <div className={styles.shade} aria-hidden="true" />
        {slide.kind === 'banner'
          ? (
            <div key={slide.key} className={`container ${styles.content}`} aria-roledescription="diapositiva" aria-label={`${index + 1} de ${count}`}>
              {slide.banner.artUrl && <img className={styles.promoArt} src={slide.banner.artUrl} alt="" decoding="async" />}
              <div className={styles.copy}>
                <p className={styles.kicker}>Promoción <Star size={14} fill="currentColor" aria-hidden="true" className={styles.star} /></p>
                <h1>{slide.banner.title}</h1>
                {slide.banner.text && <p className={styles.synopsis}>{slide.banner.text}</p>}
                <div className={styles.actions}>
                  {/^https?:\/\//.test(slide.banner.href)
                    ? <a href={slide.banner.href} className={styles.buy} target="_blank" rel="noopener noreferrer">{slide.banner.ctaLabel ?? 'Ver más'} <ExternalLink size={16} /></a>
                    : <Link to={slide.banner.href} className={styles.buy}>{slide.banner.ctaLabel ?? 'Ver más'}</Link>}
                </div>
              </div>
            </div>
          )
          : (
            <div key={slide.key} className={`container ${styles.content}`} aria-roledescription="diapositiva" aria-label={`${index + 1} de ${count}`}>
              <PosterArt className={styles.poster} title={slide.movie.title} accent={slide.movie.accent} rating={slide.movie.rating.code} src={slide.movie.posterUrl} decorative />
              <div className={styles.copy}>
                <p className={styles.kicker}>{slide.movie.isSpecialEvent ? 'Evento especial' : STAGE_LABELS[slide.movie.stage]} <Star size={14} fill="currentColor" aria-hidden="true" className={styles.star} /></p>
                <h1>{slide.movie.title}</h1>
                <p className={styles.meta}>
                  <span className={styles.tag} data-rating={slide.movie.rating.code} title={slide.movie.rating.description}>{slide.movie.rating.code}</span>
                  {slide.movie.genres.join(', ')} · {durationLabel(slide.movie.durationMinutes)}
                </p>
                <p className={styles.synopsis}>{slide.movie.synopsis}</p>
                <div className={styles.actions}>
                  <button type="button" className={styles.buy} aria-expanded={buying} onClick={buy}><Ticket size={18} /> Comprar boletos</button>
                  <Link to={`/peliculas/${slide.movie.slug}`} className={`btn btn-dark ${styles.ghost}`}>Ver detalles</Link>
                  {/* El tráiler con sonido también sirve cuando el fondo no puede reproducirlo (celular, «reducir movimiento»). */}
                  {slide.movie.trailerUrl && (
                    <button type="button" className={`btn btn-dark ${styles.ghost}`} aria-haspopup="dialog" onClick={() => setTrailer(true)}><Play size={17} /> Ver tráiler</button>
                  )}
                </div>
              </div>
            </div>
          )}
        {count > 1 && (
          <>
            <button type="button" className={`${styles.arrow} ${styles.previous}`} aria-label="Destacado anterior" onClick={() => go(-1)}><ChevronLeft size={30} strokeWidth={1.6} /></button>
            <button type="button" className={`${styles.arrow} ${styles.next}`} aria-label="Destacado siguiente" onClick={() => go(1)}><ChevronRight size={30} strokeWidth={1.6} /></button>
            <div className={styles.dots} role="group" aria-label="Elegir destacado">
              {slides.map((item, i) => (
                <button key={item.key} type="button" aria-pressed={i === index} aria-label={item.kind === 'movie' ? item.movie.title : item.banner.title} onClick={() => setIndex(i)} />
              ))}
            </div>
            <button type="button" className={styles.pause} aria-label={paused ? 'Reanudar carrusel' : 'Pausar carrusel'} onClick={() => setPaused(!paused)}>
              {paused ? <Play size={16} /> : <Pause size={16} />}
            </button>
          </>
        )}
      </section>
      {buying && movie && <QuickBuy key={movie.id} movie={movie} onClose={() => setBuying(false)} />}
      {movie && <TrailerDialog movieId={movie.id} title={movie.title} url={movie.trailerUrl} open={trailer} onClose={() => setTrailer(false)} />}
    </>
  )
}
