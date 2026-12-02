/**
 * Logotipo de Cinépolis dibujado en línea, del color del texto que lo rodea (`currentColor`).
 * Fijo en el encabezado y el pie; animado en la pantalla de carga, como `cinepolis-wordmark-animado.svg`:
 * tres capas que se revelan de izquierda a derecha y, al final, los puntos de las «i».
 * Con `hurry` (el sitio ya está listo) la animación acelera para terminar pronto.
 */
import { useEffect, useId, useLayoutEffect, useRef, type AnimationEvent } from 'react'
import { WORDMARK_DOTS, WORDMARK_LAYERS, WORDMARK_VIEWBOX } from './brandShapes'
import { cx } from '@/shared/lib/cx'
import styles from './Wordmark.module.css'

/** Pausa con el logotipo completo antes de avisar que terminó. */
const HOLD_MS = 450
/** Con el sitio listo, lo que falte de la animación corre a esta velocidad. */
const HURRY_RATE = 4
const REVEAL = 'M 300 2179 H 4060'

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

interface Props {
  animated?: boolean
  hurry?: boolean
  /** Solo animado: la animación terminó (o no hay animación por «reducir movimiento»). */
  onDone?: () => void
  className?: string
}

export default function Wordmark({ animated = false, hurry = false, onDone, className }: Props) {
  const id = useId()
  const svg = useRef<SVGSVGElement>(null)
  const lastDot = useRef<SVGPathElement>(null)
  const done = useRef(onDone)
  const hurried = useRef(hurry)
  useEffect(() => { done.current = onDone }, [onDone])

  // De diseño: con el sitio dibujándose, un efecto normal llegaba tarde a acelerar.
  useLayoutEffect(() => {
    hurried.current = hurry
    if (!animated || !hurry) return
    svg.current?.getAnimations?.({ subtree: true }).forEach(animation => { animation.playbackRate = HURRY_RATE })
  }, [animated, hurry])

  // Sin movimiento se muestra el logotipo completo y se avisa de inmediato.
  useEffect(() => {
    if (!animated || !reducedMotion()) return
    const timer = window.setTimeout(() => done.current?.(), 0)
    return () => clearTimeout(timer)
  }, [animated])

  function finished(event: AnimationEvent) {
    if (event.target !== lastDot.current) return
    window.setTimeout(() => done.current?.(), hurried.current ? 0 : HOLD_MS)
  }

  const mask = (layer: number) => `${id}m${layer}`
  return (
    <svg ref={svg} className={cx(styles.wordmark, animated && styles.animated, className)} viewBox={WORDMARK_VIEWBOX}
      fill="currentColor" aria-hidden="true" focusable="false" onAnimationEnd={animated ? finished : undefined}>
      {animated && (
        <defs>
          {WORDMARK_LAYERS.map((_, layer) => (
            <mask key={layer} id={mask(layer)} maskUnits="userSpaceOnUse" x="0" y="0" width="4358" height="4358">
              <path className={cx(styles.reveal, styles[`r${layer}`])} pathLength="100" fill="none" stroke="#fff" strokeWidth="4400" d={REVEAL} />
            </mask>
          ))}
        </defs>
      )}
      {WORDMARK_LAYERS.map((paths, layer) => (
        <g key={layer} mask={animated ? `url(#${mask(layer)})` : undefined}>
          {paths.map((d, i) => <path key={`${layer}-${i}`} d={d} />)}
        </g>
      ))}
      {WORDMARK_DOTS.map((d, i) => (
        <path key={`dot-${i}`} ref={i === WORDMARK_DOTS.length - 1 ? lastDot : undefined} className={animated ? cx(styles.dot, styles[`d${i}`]) : undefined} d={d} />
      ))}
    </svg>
  )
}
