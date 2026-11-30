/**
 * Pantalla de carga al abrir el sitio. La animación se adapta a la carga: si el sitio queda listo antes,
 * acelera para terminar en menos de medio segundo; si tarda más, el logo completo espera.
 */
import { useState } from 'react'
import { CineLogo } from '@/shared/ui/CineLoader'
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
      <CineLogo mode="once" hurry={ready} onDone={() => setPlayed(true)} className={styles.logo} />
    </div>
  )
}
