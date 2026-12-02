/**
 * Pantalla de carga al abrir el sitio: el logotipo de Cinépolis se dibuja una vez. Si el sitio queda listo
 * antes, la animación acelera para terminar pronto; si tarda más, el logotipo completo espera.
 */
import { useState } from 'react'
import Wordmark from '@/shared/ui/Wordmark'
import { cx } from '@/shared/lib/cx'
import styles from './Splash.module.css'

interface Props {
  /** El sitio ya está listo detrás de la pantalla de carga. */
  ready: boolean
  onClosed: () => void
}

export default function Splash({ ready, onClosed }: Props) {
  const [played, setPlayed] = useState(false)
  const leaving = ready && played
  return (
    <div className={cx(styles.splash, leaving && styles.hide)} role="status" aria-label="Cargando"
      onTransitionEnd={event => { if (leaving && event.target === event.currentTarget) onClosed() }}>
      <Wordmark animated hurry={ready} onDone={() => setPlayed(true)} className={styles.logo} />
    </div>
  )
}
