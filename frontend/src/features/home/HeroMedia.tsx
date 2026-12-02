/**
 * Fondo de una diapositiva de la portada: el tráiler en silencio y en bucle en pantallas anchas,
 * y la imagen de la película (banner) en celular, con «reducir movimiento» o con ahorro de datos.
 * Si el video no carga, queda la imagen; sin imagen, el fondo animado del color de la película.
 *
 * Algunos tráileres del CDN de Cinépolis vienen en HEVC (H.265): muchos navegadores solo reproducen el audio
 * y el video se queda en un cuadro fijo. Otros pesan cientos de MB (4K) y no arrancan. En esos casos se usa la imagen:
 * - sin imagen de video al cargar (`videoWidth` 0) o más alto que 1080 px;
 * - si no empieza a reproducirse en `START_MS` o no pinta cuadros nuevos mientras avanza.
 */
import { useEffect, useRef, useState, type RefObject } from 'react'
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

/** Tiempo máximo para que el tráiler empiece a reproducirse. */
const START_MS = 8000
/** Tiempo de reproducción tras el cual debe haber cuadros nuevos en pantalla. */
const FRAMES_MS = 2500
/** Un fondo más alto que esto (4K) pesa demasiado para reproducirse en bucle. */
const MAX_HEIGHT = 1080

/** Tráileres que no se pudieron ver en esta visita: no se vuelven a intentar al regresar a la diapositiva. */
const failedTrailers = new Set<string>()

/** Vigila que el tráiler realmente se vea; si no, llama a `onFail` para mostrar la imagen. */
function useTrailerWatch(video: RefObject<HTMLVideoElement | null>, url: string | null, onFail: (url: string) => void) {
  const fail = useRef(onFail)
  useEffect(() => { fail.current = onFail })
  useEffect(() => {
    const element = video.current
    if (!element || !url) return
    let done = false
    const give = () => {
      if (done) return
      done = true
      failedTrailers.add(url)
      fail.current(url)
    }
    const timers: number[] = [window.setTimeout(give, START_MS)]
    const checkSize = () => { if (element.videoWidth === 0 || element.videoHeight > MAX_HEIGHT) give() }
    const onPlaying = () => {
      window.clearTimeout(timers[0])
      const frames = () => element.getVideoPlaybackQuality?.().totalVideoFrames ?? 0
      const start = frames()
      // Avanza el tiempo pero no hay cuadros nuevos: solo se decodifica el audio.
      timers.push(window.setTimeout(() => { if (!element.paused && frames() - start < 2) give() }, FRAMES_MS))
    }
    element.addEventListener('loadedmetadata', checkSize)
    element.addEventListener('playing', onPlaying)
    if (element.readyState >= 1) checkSize()
    return () => {
      done = true
      timers.forEach(timer => window.clearTimeout(timer))
      element.removeEventListener('loadedmetadata', checkSize)
      element.removeEventListener('playing', onPlaying)
    }
  }, [video, url])
}

export default function HeroMedia({ movie }: { movie: Movie }) {
  const videoAllowed = useVideoAllowed()
  const [failed, setFailed] = useState<Set<string>>(() => new Set(failedTrailers))
  const markFailed = (url: string) => setFailed(previous => new Set(previous).add(url))
  const video = useRef<HTMLVideoElement>(null)

  const trailer = movie.trailerUrl && !failed.has(movie.trailerUrl) ? movie.trailerUrl : null
  const image = movie.backdropUrl && !failed.has(movie.backdropUrl) ? movie.backdropUrl : null
  useTrailerWatch(video, videoAllowed ? trailer : null, markFailed)

  if (videoAllowed && trailer) {
    return (
      <video ref={video} key={trailer} className={styles.media} src={trailer} poster={image ?? undefined}
        autoPlay muted loop playsInline preload="metadata" aria-hidden="true" onError={() => { failedTrailers.add(trailer); markFailed(trailer) }} />
    )
  }
  if (image) return <img key={image} className={styles.media} src={image} alt="" decoding="async" onError={() => markFailed(image)} />
  return null
}
