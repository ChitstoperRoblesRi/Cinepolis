/**
 * Indicador de carga: la «C» de Cinépolis cuyas tres franjas se dibujan y se recogen persiguiéndose,
 * como `cinepolis-C-loading.svg`. Se usa en las zonas que cargan y al cambiar de página.
 */
import { useEffect, useId, useState } from 'react'
import { C_PATHS, C_STRIPES, C_VIEWBOX } from './brandShapes'
import { cx } from '@/shared/lib/cx'
import styles from './CineLoader.module.css'

/** Espera antes de mostrar la «C»: las cargas rápidas no llegan a parpadear. */
const SHOW_AFTER = 200

/** La «C» animada en bucle, del color del texto que la rodea. */
export function LoadingC({ className }: { className?: string }) {
  const id = useId()
  return (
    <svg className={cx(styles.logo, className)} viewBox={C_VIEWBOX} fill="currentColor" aria-hidden="true" focusable="false">
      <defs>
        {C_PATHS.map((d, i) => (
          <mask key={d} id={`${id}m${i}`} maskUnits="userSpaceOnUse" x="0" y="1200" width="1500" height="1700">
            <path className={cx(styles.reveal, styles[`r${i}`])} pathLength="100" fill="none" stroke="#fff" strokeWidth="172" d={d} />
          </mask>
        ))}
      </defs>
      {C_STRIPES.map((d, i) => <path key={`c-${i}`} mask={`url(#${id}m${i})`} d={d} />)}
    </svg>
  )
}

interface Props {
  /** `area` ocupa la zona que está cargando; `overlay` flota sobre la página mientras se cambia de vista. */
  variant?: 'area' | 'overlay'
}

export default function CineLoader({ variant = 'area' }: Props) {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(true), SHOW_AFTER)
    return () => clearTimeout(timer)
  }, [])

  // La zona reserva su altura desde el inicio para que la página no salte.
  if (variant === 'overlay' && !visible) return null
  return <div className={styles[variant]} aria-hidden="true">{visible && <LoadingC />}</div>
}
