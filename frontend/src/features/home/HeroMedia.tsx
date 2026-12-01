/**
 * Fondo de una diapositiva de la portada: el tráiler en silencio y en bucle en pantallas anchas,
 * y la imagen de la película (banner) en celular, con «reducir movimiento» o con ahorro de datos.
 * Si el video no carga, queda la imagen; sin imagen, el fondo animado del color de la película.
 */
import { useEffect, useState } from 'react'
import type { Movie } from '@/domain/models'
import styles from './HeroCarousel.module.css'

const VIDEO_QUERY = '(min-width: 768px) and (prefers-reduced-motion: no-preference)'

function saveData() {
  return (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true
}

/** Si se puede reproducir video de fondo; cambia al girar la pantalla o cambiar el tamaño. */
function useVideoAllowed() {
  const [allowed, setAllowed] = useState(() => window.matchMedia(VIDEO_QUERY).matches && !saveData())
  useEffect(() => {
    const query = window.matchMedia(VIDEO_QUERY)
    const update = () => setAllowed(query.matches && !saveData())
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  return allowed
}

export default function HeroMedia({ movie }: { movie: Movie }) {
  const videoAllowed = useVideoAllowed()
  const [failed, setFailed] = useState<Set<string>>(() => new Set())
  const markFailed = (url: string) => setFailed(previous => new Set(previous).add(url))

  const trailer = movie.trailerUrl && !failed.has(movie.trailerUrl) ? movie.trailerUrl : null
  const image = movie.backdropUrl && !failed.has(movie.backdropUrl) ? movie.backdropUrl : null

  if (videoAllowed && trailer) {
    return (
      <video key={trailer} className={styles.media} src={trailer} poster={image ?? undefined}
        autoPlay muted loop playsInline preload="metadata" aria-hidden="true" onError={() => markFailed(trailer)} />
    )
  }
  if (image) return <img key={image} className={styles.media} src={image} alt="" decoding="async" onError={() => markFailed(image)} />
  return null
}
