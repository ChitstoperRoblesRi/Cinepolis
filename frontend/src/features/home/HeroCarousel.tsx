/**
 * Portada con cartel pequeño y, de fondo, el tráiler (pantallas anchas) o la imagen de la película (celular).
 * Sin tráiler ni imagen queda el fondo oscuro.
 * Como en el prototipo, la portada sube bajo el encabezado y la barra de cines, que se vuelven transparentes
 * mientras la portada está debajo (`html[data-over-hero]`).
 */
import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { Link } from 'react-router'
import { ChevronLeft, ChevronRight, Pause, Play, Star, Ticket } from 'lucide-react'
import PosterArt from '@/shared/ui/PosterArt'
import QuickBuy from './QuickBuy'
import HeroMedia from './HeroMedia'
import { appStore } from '@/app/stores/app'
import { STAGE_LABELS, durationLabel } from '@/domain/labels'
import type { Movie } from '@/domain/models'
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

export default function HeroCarousel({ movies }: { movies: Movie[] }) {
  const [index, setIndexState] = useState(0)
  const [buying, setBuying] = useState(false)
  const [paused, setPaused] = useState(reducedMotion)
  const hero = useRef<HTMLElement>(null)
  const chrome = useUnderChrome(hero)
  const movie = movies[index] ?? movies[0]
  const count = movies.length

  /** Cambiar de diapositiva cierra la compra rápida. */
  function setIndex(next: number) {
    setIndexState(next)
    setBuying(false)
  }
  const go = (step: number) => setIndex((index + step + count) % count)

  // Avance automático cada 8 s, salvo en pausa, durante la compra rápida o con una sola película.
  useEffect(() => {
    if (paused || buying || count < 2) return
    const timer = window.setInterval(() => {
      setIndexState(current => (current + 1) % count)
    }, 8000)
    return () => clearInterval(timer)
  }, [paused, buying, count])

  // Sin cine elegido primero se pide el cine y luego se muestra la película.
  function buy() {
    if (!movie) return
    if (!appStore.getState().selectedComplexIds.length) appStore.getState().askForComplexes(`/peliculas/${movie.slug}`)
    else setBuying(!buying)
  }

  if (!movie) return null
  return (
    <>
      <section ref={hero} className={styles.hero} style={{ '--chrome': `${chrome}px` } as CSSProperties} aria-roledescription="carrusel" aria-label="Destacados">
        <div className={styles.backdrop} aria-hidden="true">
          <HeroMedia movie={movie} />
        </div>
        <div className={styles.shade} aria-hidden="true" />
        <div key={movie.id} className={`container ${styles.content}`} aria-roledescription="diapositiva" aria-label={`${index + 1} de ${count}`}>
          <PosterArt className={styles.poster} title={movie.title} accent={movie.accent} rating={movie.rating.code} src={movie.posterUrl} decorative />
          <div className={styles.copy}>
            <p className={styles.kicker}>{movie.isSpecialEvent ? 'Evento especial' : STAGE_LABELS[movie.stage]} <Star size={14} fill="currentColor" aria-hidden="true" className={styles.star} /></p>
            <h1>{movie.title}</h1>
            <p className={styles.meta}>
              <span className={styles.tag} data-rating={movie.rating.code} title={movie.rating.description}>{movie.rating.code}</span>
              {movie.genres.join(', ')} · {durationLabel(movie.durationMinutes)}
            </p>
            <p className={styles.synopsis}>{movie.synopsis}</p>
            <div className={styles.actions}>
              <button type="button" className={styles.buy} aria-expanded={buying} onClick={buy}><Ticket size={18} /> Comprar boletos</button>
              <Link to={`/peliculas/${movie.slug}`} className={`btn btn-dark ${styles.ghost}`}>Ver detalles</Link>
            </div>
          </div>
        </div>
        {count > 1 && (
          <>
            <button type="button" className={`${styles.arrow} ${styles.previous}`} aria-label="Destacado anterior" onClick={() => go(-1)}><ChevronLeft size={30} strokeWidth={1.6} /></button>
            <button type="button" className={`${styles.arrow} ${styles.next}`} aria-label="Destacado siguiente" onClick={() => go(1)}><ChevronRight size={30} strokeWidth={1.6} /></button>
            <div className={styles.dots} role="group" aria-label="Elegir destacado">
              {movies.map((item, i) => <button key={item.id} type="button" aria-pressed={i === index} aria-label={item.title} onClick={() => setIndex(i)} />)}
            </div>
            <button type="button" className={styles.pause} aria-label={paused ? 'Reanudar carrusel' : 'Pausar carrusel'} onClick={() => setPaused(!paused)}>
              {paused ? <Play size={16} /> : <Pause size={16} />}
            </button>
          </>
        )}
      </section>
      {buying && <QuickBuy key={movie.id} movie={movie} onClose={() => setBuying(false)} />}
    </>
  )
}
