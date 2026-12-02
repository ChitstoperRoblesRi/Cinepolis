/**
 * Tráiler en una ventana, con sonido y controles. Algunos tráileres del CDN vienen en HEVC (H.265):
 * si el navegador no puede mostrar la imagen (o el archivo no carga), se explica en lugar de dejar la pantalla negra.
 */
import { useState } from 'react'
import { Film } from 'lucide-react'
import BaseDialog from '@/shared/ui/BaseDialog'
import styles from './TrailerDialog.module.css'

interface Props {
  title: string
  url: string | null
  open: boolean
  onClose: () => void
}

export default function TrailerDialog({ title, url, open, onClose }: Props) {
  const [failed, setFailed] = useState<string | null>(null)
  const broken = url !== null && failed === url
  return (
    <BaseDialog open={open && url !== null} label={`Tráiler de ${title}`} size="large" onClose={onClose} header={<h2>Tráiler · {title}</h2>}>
      {open && url && (broken
        ? (
          <div className={styles.fallback} role="status">
            <Film size={32} aria-hidden="true" />
            <p>Tu navegador no puede reproducir este tráiler.</p>
            <p className="muted">Prueba con otro navegador o desde otro equipo.</p>
          </div>
        )
        : (
          // Sin imagen al cargar (`videoWidth` 0): el navegador solo puede reproducir el audio.
          <video key={url} className={styles.video} src={url} controls autoPlay playsInline preload="metadata"
            onLoadedMetadata={event => { if (event.currentTarget.videoWidth === 0) setFailed(url) }}
            onError={() => setFailed(url)}>
            <track kind="captions" />
          </video>
        ))}
    </BaseDialog>
  )
}
