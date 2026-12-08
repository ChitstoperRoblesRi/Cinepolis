/**
 * Fondo de una diapositiva de la portada: la imagen de la película (banner) y, encima, el tráiler en silencio y en bucle
 * en pantallas anchas. El video empieza transparente y aparece con un fundido solo cuando ya pinta cuadros, así que
 * mientras carga se ve la imagen (no una pantalla negra ni un cuadro congelado). En celular, con «reducir movimiento»
 * o con ahorro de datos solo se usa la imagen; sin imagen queda el fondo oscuro.
 *
 * Algunos tráileres del CDN de Cinépolis vienen en HEVC (H.265): muchos navegadores solo reproducen el audio. Otros pesan
 * cientos de MB (4K) o tienen el índice al final del archivo y tardan en arrancar. Se deja la imagen si:
 * - no hay imagen de video al cargar (`videoWidth` 0) o es más alto que 1080 px;
 * - no empieza a reproducirse en `START_MS` o no pinta cuadros nuevos en `FRAMES_MS` mientras avanza.
 *
 * Los tráileres de YouTube van en su reproductor incrustado, sin sonido, sin controles y en bucle, recortado para cubrir
 * el fondo. Desde fuera no se puede saber cuándo pinta cuadros: aparece con el fundido `YOUTUBE_FADE_MS` después de cargar
 * (antes se ve la imagen), y si no carga en `START_MS` se deja la imagen.
 */
import { useEffect, useRef, useState, type RefObject } from 'react'
import type { Movie } from '@/domain/models'
import { cx } from '@/shared/lib/cx'
import { youtubeEmbedUrl, youtubeId } from '@/shared/lib/youtube'
import styles from './HeroCarousel.module.css'

const VIDEO_QUERY = '(min-width: 768px) and (prefers-reduced-motion: no-preference)'

function saveData() {
  return (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true
}

/** Si se puede reproducir video de fondo; cambia al girar la pantalla o cambiar el tamaño. */
export function useVideoAllowed() {
  const [allowed, setAllowed] = useState(() => window.matchMedia(VIDEO_QUERY).matches && !saveData())
  useEffect(() => {
    const query = window.matchMedia(VIDEO_QUERY)
    const update = () => setAllowed(query.matches && !saveData())
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  return allowed
}

/** Tiempo máximo para que el tráiler empiece a reproducirse (los que tienen el índice al final tardan más). */
const START_MS = 12_000
/** Tiempo de reproducción en el que debe haber cuadros nuevos en pantalla. */
const FRAMES_MS = 2500
/** Cada cuánto se revisa si ya hay cuadros nuevos. */
const POLL_MS = 250
/** Un fondo más alto que esto (4K) pesa demasiado para reproducirse en bucle. */
const MAX_HEIGHT = 1080

/** Tras cargar el reproductor de YouTube, tiempo aproximado hasta que el video ya se ve (evita mostrar su pantalla negra). */
const YOUTUBE_FADE_MS = 1800

/** Tráileres que no se pudieron ver en esta visita: no se vuelven a intentar al regresar a la diapositiva. */
const failedTrailers = new Set<string>()

/** Vigila que el tráiler realmente se vea: `onReady` cuando pinta cuadros; `onFail` para quedarse con la imagen. */
function useTrailerWatch(video: RefObject<HTMLVideoElement | null>, url: string | null, onReady: (url: string) => void, onFail: (url: string) => void) {
  const handlers = useRef({ onReady, onFail })
  useEffect(() => { handlers.current = { onReady, onFail } })
  useEffect(() => {
    const element = video.current
    if (!element || !url) return
    let done = false
    const timers: number[] = []
    const give = () => {
      if (done) return
      done = true
      failedTrailers.add(url)
      handlers.current.onFail(url)
    }
    timers.push(window.setTimeout(give, START_MS))
    const checkSize = () => { if (element.videoWidth === 0 || element.videoHeight > MAX_HEIGHT) give() }
    const onPlaying = () => {
      timers.forEach(timer => window.clearTimeout(timer))
      const frames = () => element.getVideoPlaybackQuality?.().totalVideoFrames ?? 0
      const start = frames()
      const since = Date.now()
      const poll = () => {
        if (done) return
        if (frames() - start >= 2) {
          done = true
          handlers.current.onReady(url)
        } else if (Date.now() - since >= FRAMES_MS) {
          // Avanza el tiempo pero no hay cuadros nuevos: solo se decodifica el audio.
          if (!element.paused) give()
        } else timers.push(window.setTimeout(poll, POLL_MS))
      }
      timers.push(window.setTimeout(poll, POLL_MS))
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

/** Estado del tráiler de fondo: cargando, a la vista o sin tráiler (solo imagen). */
export type VideoState = 'loading' | 'playing' | 'none'

interface Props {
  movie: Movie
  /** Avisa el estado del tráiler: el carrusel espera mientras carga y da más tiempo mientras se ve. */
  onVideo?: (state: VideoState) => void
}

export default function HeroMedia({ movie, onVideo }: Props) {
  const videoAllowed = useVideoAllowed()
  const [failed, setFailed] = useState<Set<string>>(() => new Set(failedTrailers))
  const [ready, setReady] = useState<string | null>(null)
  const video = useRef<HTMLVideoElement>(null)
  const report = useRef(onVideo)
  useEffect(() => { report.current = onVideo })

  const trailer = videoAllowed && movie.trailerUrl && !failed.has(movie.trailerUrl) ? movie.trailerUrl : null
  const youtube = youtubeId(trailer)
  const image = movie.backdropUrl && !failed.has(movie.backdropUrl) ? movie.backdropUrl : null
  const playing = trailer !== null && ready === trailer
  const videoState: VideoState = !trailer ? 'none' : playing ? 'playing' : 'loading'
  useEffect(() => { report.current?.(videoState) }, [videoState])

  const markFailed = (url: string) => setFailed(previous => new Set(previous).add(url))
  useTrailerWatch(video, youtube ? null : trailer, setReady, markFailed)

  // YouTube: si el reproductor no carga a tiempo se deja la imagen.
  const [youtubeLoaded, setYoutubeLoaded] = useState<string | null>(null)
  useEffect(() => {
    if (!youtube || !trailer) return
    if (youtubeLoaded === trailer) {
      const timer = window.setTimeout(() => setReady(trailer), YOUTUBE_FADE_MS)
      return () => window.clearTimeout(timer)
    }
    const timer = window.setTimeout(() => { failedTrailers.add(trailer); markFailed(trailer) }, START_MS)
    return () => window.clearTimeout(timer)
  }, [youtube, trailer, youtubeLoaded])

  return (
    <>
      {image && <img key={image} className={styles.media} src={image} alt="" decoding="async" onError={() => markFailed(image)} />}
      {trailer && youtube && (
        <iframe key={trailer} className={cx(styles.media, styles.video, styles.youtube, playing && styles.ready)}
          src={youtubeEmbedUrl(youtube, { background: true })} title={`Tráiler de ${movie.title}`} tabIndex={-1} aria-hidden="true"
          allow="autoplay; encrypted-media" referrerPolicy="strict-origin-when-cross-origin" onLoad={() => setYoutubeLoaded(trailer)} />
      )}
      {trailer && !youtube && (
        <video ref={video} key={trailer} className={cx(styles.media, styles.video, playing && styles.ready)} src={trailer}
          autoPlay muted loop playsInline preload="auto" aria-hidden="true" onError={() => { failedTrailers.add(trailer); markFailed(trailer) }} />
      )}
    </>
  )
}
