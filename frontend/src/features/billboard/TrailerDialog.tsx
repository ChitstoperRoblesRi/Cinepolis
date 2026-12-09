import { useEffect, useState } from 'react'
import { Film } from 'lucide-react'
import { useConfig } from '@/app/services'
import BaseDialog from '@/shared/ui/BaseDialog'
import { youtubeEmbedUrl, youtubeId } from '@/shared/lib/youtube'
import styles from './TrailerDialog.module.css'

interface Props {
  movieId: string
  title: string
  url: string | null
  open: boolean
  onClose: () => void
}

function MovieTrailer({ title, url, compatible }: { title: string; url: string; compatible: string | null }) {
  const [source, setSource] = useState<'original' | 'compatible' | 'failed'>('original')
  const [loaded, setLoaded] = useState(false)
  const youtube = youtubeId(url)
  const fallback = compatible ? 'compatible' : 'failed'
  useEffect(() => {
    if (youtube || source !== 'original' || loaded) return
    const limit = window.setTimeout(() => setSource(fallback), 12_000)
    return () => window.clearTimeout(limit)
  }, [youtube, source, loaded, fallback])

  if (youtube) return (
    <>
      <iframe className={styles.video} src={youtubeEmbedUrl(youtube)} title={`Tráiler de ${title}`}
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
      <p className={styles.link}><a href={`https://www.youtube.com/watch?v=${youtube}`} target="_blank" rel="noreferrer">Abrir en YouTube</a></p>
    </>
  )

  if (source === 'failed') return (
    <div className={styles.fallback} role="status">
      <Film size={32} aria-hidden="true" />
      <p>No pudimos reproducir este tráiler.</p>
      <a href={url} target="_blank" rel="noreferrer">Abrir el vídeo original</a>
    </div>
  )

  const original = source === 'original'
  const fail = () => { setLoaded(false); setSource(original ? fallback : 'failed') }
  return (
    <>
      <video key={source} className={styles.video} src={original ? url : compatible ?? undefined} controls autoPlay playsInline preload="metadata"
        onLoadedMetadata={event => { if (event.currentTarget.videoWidth === 0) fail() }}
        onLoadedData={() => setLoaded(true)} onError={fail}>
        <track kind="captions" />
      </video>
      {source === 'compatible' && !loaded && <p className={styles.link} role="status">Preparando una versión compatible del tráiler…</p>}
    </>
  )
}

export default function TrailerDialog({ movieId, title, url, open, onClose }: Props) {
  const config = useConfig()
  const original = url?.trim()
  const remote = original && URL.canParse(original) ? new URL(original) : null
  const safeUrl = remote?.protocol === 'https:' || remote?.protocol === 'http:' ? remote.href : null
  const compatible = config.apiMode === 'cinepolis' && remote?.origin === 'https://pimcore-content.cinepolis.com'
    && remote.pathname.startsWith('/assets/Mexico/Tickets/Movies/') && remote.pathname.toLowerCase().endsWith('.mp4')
    ? `${config.apiBaseUrl.replace(/\/$/, '')}/peliculas/${encodeURIComponent(movieId)}/trailer-compatible` : null
  return (
    <BaseDialog open={open && url !== null} label={`Tráiler de ${title}`} size="large" onClose={onClose} header={<h2>Tráiler · {title}</h2>}>
      {open && (safeUrl ? <MovieTrailer key={safeUrl} title={title} url={safeUrl} compatible={compatible} />
        : <p className={styles.link} role="status">El enlace de este tráiler no está disponible.</p>)}
    </BaseDialog>
  )
}
