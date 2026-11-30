/** Logo animado del sitio para las esperas. La animación viene de `logo/loader-cine.html`. */
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { cx } from '@/shared/lib/cx'
import styles from './CineLoader.module.css'

/** Duración de la animación completa y pausa final con el logo armado. */
const TOTAL = 4800
const INTRO_HOLD = 500
/** Con el sitio listo, lo que falte de la animación se reproduce en este tiempo. */
const HURRY_MS = 450
/** En las cargas se repite la misma animación al doble de velocidad. */
const LOOP_SPEED = 2
const LOOP_HOLD = 450
const LOOP_FADE = 250
/** Espera antes de mostrar el logo: las cargas rápidas no llegan a parpadear. */
const SHOW_AFTER = 200

const HOLES = [
  'translate(200 317.5) rotate(90)',
  'translate(116.9 283.1) rotate(135)',
  'translate(82.5 200) rotate(180)',
  'translate(116.9 116.9) rotate(225)',
  'translate(200 82.5) rotate(270)'
]

/** Recorrido en espiral del avión, con `u` de 0 a 1. */
function point(u: number) {
  const angle = -0.862 + 10.287 * (1 - Math.pow(1 - u, 2))
  const radius = 204 * Math.pow(1 - u, 1.15)
  return { x: 207 + radius * Math.cos(angle), y: 200 + radius * Math.sin(angle) }
}

const TRAIL = Array.from({ length: 141 }, (_, i) => {
  const { x, y } = point(i / 140)
  return `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`
}).join(' ')

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

interface LogoProps {
  /** `once` se reproduce una vez y avisa al terminar; `loop` se repite mientras dura la espera. */
  mode: 'once' | 'loop'
  /** Solo en `once`: el sitio ya está listo, así que la animación acelera para terminar pronto. */
  hurry?: boolean
  onDone?: () => void
  className?: string
}

export function CineLogo({ mode, hurry = false, onDone, className }: LogoProps) {
  const id = useId()
  const svg = useRef<SVGSVGElement>(null)
  const wipe = useRef<SVGPathElement>(null)
  const trail = useRef<SVGPathElement>(null)
  const plane = useRef<SVGGElement>(null)
  const done = useRef(onDone)

  const hurried = useRef(hurry)

  useEffect(() => { done.current = onDone }, [onDone])
  // De diseño y no pasivo: con el sitio dibujándose, un efecto normal llegaba casi un segundo tarde.
  useLayoutEffect(() => { hurried.current = hurry }, [hurry])

  useEffect(() => {
    /** Dibuja el cuadro que corresponde al milisegundo `ms` de la animación completa. */
    function draw(ms: number) {
      const v = ms < 2000 ? 0.5 - 0.5 * Math.cos(Math.PI * ms / 2000) : 1
      const u = Math.max(0, Math.min(1, (ms - 1100) / 3600))
      const p = point(u)
      const a = point(Math.max(0, u - 0.004))
      const b = point(Math.min(1, u + 0.004))
      let heading = Math.atan2(b.y - a.y, b.x - a.x)
      if (u > 0.88) {
        // Al final el avión gira hasta quedar como el triángulo de reproducir.
        const k = Math.min(1, (u - 0.88) / 0.12)
        const turn = Math.atan2(Math.sin(-heading), Math.cos(-heading))
        heading += turn * k * k * (3 - 2 * k)
      }
      const scale = 0.45 + 0.55 * (1 - Math.pow(1 - u, 3))
      wipe.current?.setAttribute('stroke-dasharray', `${(0.034 + 0.942 * v).toFixed(4)} 3`)
      plane.current?.setAttribute('transform', `translate(${p.x.toFixed(2)} ${p.y.toFixed(2)}) rotate(${(heading * 180 / Math.PI).toFixed(2)}) scale(${scale.toFixed(3)})`)
      plane.current?.setAttribute('opacity', Math.min(1, u * 8).toFixed(2))
      trail.current?.setAttribute('stroke-dashoffset', (0.22 - u).toFixed(4))
      trail.current?.setAttribute('opacity', (u < 0.85 ? 0.55 : 0.55 * (1 - (u - 0.85) / 0.15)).toFixed(2))
    }

    let request = 0
    let timer = 0
    // Sin movimiento: se muestra el logo terminado.
    if (reducedMotion()) {
      draw(TOTAL)
      timer = window.setTimeout(() => done.current?.(), 0)
      return () => clearTimeout(timer)
    }

    const speed = mode === 'loop' ? LOOP_SPEED : 1
    const cycle = TOTAL / speed + LOOP_HOLD
    // El avance se acumula cuadro por cuadro para poder cambiar de velocidad a medio camino.
    let last: number | null = null
    let elapsed = 0
    let rate = 1
    const tick = (now: number) => {
      elapsed += last === null ? 0 : Math.max(0, now - last) * rate
      last = now
      if (mode === 'loop') {
        const t = elapsed % cycle
        draw(Math.min(TOTAL, t * speed))
        if (svg.current) svg.current.style.opacity = String(Math.min(1, (cycle - t) / LOOP_FADE))
      } else {
        // En cuanto el sitio está listo, lo que falta se reparte en HURRY_MS: la carga rápida no espera la animación completa.
        if (hurried.current && rate === 1) rate = Math.max(1, (TOTAL - elapsed) / HURRY_MS)
        draw(Math.min(TOTAL, elapsed))
        if (elapsed >= TOTAL) {
          timer = window.setTimeout(() => done.current?.(), rate > 1 ? 0 : INTRO_HOLD)
          return
        }
      }
      request = requestAnimationFrame(tick)
    }
    draw(0)
    request = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(request)
      clearTimeout(timer)
    }
  }, [mode])

  const url = (name: string) => `url(#${id}${name})`
  return (
    <svg ref={svg} className={cx(styles.logo, className)} viewBox="30 30 340 340" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${id}g`} gradientUnits="userSpaceOnUse" x1="50" y1="50" x2="350" y2="350">
          <stop offset="0" stopColor="#2563EB" /><stop offset="1" stopColor="#7C3AED" />
        </linearGradient>
        <linearGradient id={`${id}p`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#F472B6" /><stop offset="1" stopColor="#FB7185" />
        </linearGradient>
        <mask id={`${id}m`} maskUnits="userSpaceOnUse" x="0" y="0" width="400" height="400">
          <rect width="400" height="400" fill="#000" />
          <circle cx="200" cy="200" r="117.5" fill="none" stroke="#fff" strokeWidth="66" />
          <polygon points="200,159.3 400,116.7 400,283.3 200,240.7" fill="#000" />
          {HOLES.map(hole => <rect key={hole} x="-15" y="-12" width="30" height="24" rx="7" fill="#000" transform={hole} />)}
        </mask>
        <filter id={`${id}f`} filterUnits="userSpaceOnUse" x="0" y="0" width="400" height="400"><feGaussianBlur stdDeviation="9" /></filter>
        <mask id={`${id}r`} maskUnits="userSpaceOnUse" x="0" y="0" width="400" height="400">
          <path ref={wipe} d="M317.05 189.76 A117.5 117.5 0 1 0 317.05 210.24" pathLength="1" fill="none" stroke="#fff" strokeWidth="130" strokeDasharray="0 3" filter={url('f')} />
        </mask>
      </defs>
      <g mask={url('r')}><rect width="400" height="400" fill={url('g')} mask={url('m')} /></g>
      <path ref={trail} d={TRAIL} pathLength="1" fill="none" stroke="#F472B6" strokeWidth="4" strokeLinecap="round" strokeDasharray="0.22 3" strokeDashoffset="0.22" opacity="0" />
      <g ref={plane} opacity="0">
        <path d="M-27 -48 L-27 48 L55 0 Z" fill={url('p')} stroke={url('p')} strokeWidth="16" strokeLinejoin="round" />
      </g>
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
  return <div className={styles[variant]} aria-hidden="true">{visible && <CineLogo mode="loop" />}</div>
}
