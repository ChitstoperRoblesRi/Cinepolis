/**
 * Mapa de la sala. Se navega con flechas (un solo punto de tabulación) y cada estado
 * se distingue por color, forma y texto, no solo por color.
 * Se puede alejar hasta el 50 %, ajustar al ancho disponible y ver en pantalla completa (en iPhone, donde el
 * navegador no lo permite para una sección, el mapa cubre la pantalla).
 */
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { Accessibility, Maximize2, Minimize2, Minus, Plus, ScanLine } from 'lucide-react'
import type { SeatCell, SeatLayout, SeatStatus } from '@/domain/models'
import { cx } from '@/shared/lib/cx'
import { columnNumbers, seatNumber } from './seatLabels'
import styles from './SeatMap.module.css'

interface Props {
  layout: SeatLayout
  statuses: Record<string, SeatStatus>
  /** Asientos marcados por este cliente. */
  selected: Set<string>
  /** Asientos apartados por este cliente (incluye los desmarcados que aún conserva): para él se ven libres. */
  mine?: Set<string>
  limitReached: boolean
  onToggle: (seat: SeatCell) => void
}

const ZOOMS = [0.5, 0.65, 0.8, 1, 1.25, 1.5]
const MIN_ZOOM = ZOOMS[0]!
const MAX_ZOOM = ZOOMS.at(-1)!
type State = 'available' | 'selected' | 'taken'

export default function SeatMap({ layout, statuses, selected, mine, limitReached, onToggle }: Props) {
  const [zoom, setZoom] = useState(1)
  const [fullscreen, setFullscreen] = useState(false)
  const frame = useRef<HTMLDivElement>(null)
  const room = useRef<HTMLDivElement>(null)
  const [focusId, setFocusId] = useState<string | null>(null)
  const grid = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const pendingFocus = useRef<string | null>(null)

  // Si la sala no cabe completa, se empieza viendo el centro, frente a la pantalla.
  useEffect(() => {
    const el = scroller.current
    if (el && el.scrollWidth > el.clientWidth) el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2
  }, [])

  // Pantalla completa del navegador; si no la permite (iPhone), el mapa cubre la ventana. Esc la cierra.
  useEffect(() => {
    const sync = () => setFullscreen(document.fullscreenElement === frame.current && frame.current !== null)
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [])
  useEffect(() => {
    if (!fullscreen || document.fullscreenElement) return
    const onKey = (event: globalThis.KeyboardEvent) => { if (event.key === 'Escape') setFullscreen(false) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [fullscreen])

  async function toggleFullscreen() {
    const element = frame.current
    if (!element) return
    if (fullscreen) {
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => undefined)
      setFullscreen(false)
      return
    }
    if (element.requestFullscreen) {
      try {
        // Algunos navegadores (o vistas incrustadas) no responden o aceptan sin entrar de verdad: se espera poco.
        await Promise.race([element.requestFullscreen(), new Promise(resolve => setTimeout(resolve, 400))])
        await new Promise(resolve => setTimeout(resolve, 150))
        if (document.fullscreenElement === element) return
      } catch { /* Sin permiso: se usa la vista que cubre la ventana. */ }
    }
    setFullscreen(true)
  }

  /** Cambia al nivel anterior o siguiente de la lista (desde un ajuste libre se va al más cercano). */
  function step(direction: 1 | -1) {
    const next = direction > 0 ? ZOOMS.find(level => level > zoom + 0.001) : [...ZOOMS].reverse().find(level => level < zoom - 0.001)
    if (next !== undefined) setZoom(next)
  }

  /** Ajusta el acercamiento para que la sala completa quepa a lo ancho. */
  function fit() {
    const box = scroller.current
    const content = room.current
    if (!box || !content) return
    const natural = content.scrollWidth / zoom
    const available = box.clientWidth - 12
    setZoom(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.floor((available / natural) * 100) / 100)))
  }

  // El foco se mueve después de que el asiento nuevo recibe tabIndex 0.
  useEffect(() => {
    const id = pendingFocus.current
    if (!id) return
    pendingFocus.current = null
    grid.current?.querySelector<HTMLElement>(`[data-seat="${CSS.escape(id)}"]`)?.focus()
  }, [focusId])

  function stateOf(seat: SeatCell): State {
    if (selected.has(seat.id)) return 'selected'
    if (mine?.has(seat.id)) return 'available'
    return (statuses[seat.id] ?? 'available') === 'available' ? 'available' : 'taken'
  }
  const disabled = (seat: SeatCell) => stateOf(seat) === 'taken' || (stateOf(seat) === 'available' && limitReached)

  // La simbología solo menciona silla de ruedas si el plano tiene esos lugares.
  const hasAccessible = layout.rows.some(row => row.cells.some(cell => cell?.kind === 'accessible'))
  const columns = columnNumbers(layout)
  const columnGuide = (
    <div className={styles.columns} aria-hidden="true">
      <span className={styles.rowLabel} />
      {columns.map((number, index) => <span key={index} className={styles.column}>{number}</span>)}
      <span className={styles.rowLabel} />
    </div>
  )
  const firstSeat = layout.rows.flatMap(row => row.cells).find(cell => cell && stateOf(cell) !== 'taken') ?? null
  const tabTarget = focusId ?? firstSeat?.id ?? null

  function label(seat: SeatCell) {
    const state = stateOf(seat)
    const kind = seat.kind === 'accessible' ? ', lugar para silla de ruedas' : seat.kind === 'companion' ? ', lugar de acompañante' : ''
    return `${seat.label}${kind}, ${state === 'selected' ? 'seleccionado' : state === 'taken' ? 'ocupado' : 'disponible'}`
  }

  function move(rowIndex: number, cellIndex: number, dRow: number, dCol: number) {
    const rows = layout.rows
    let r = rowIndex
    let c = cellIndex
    for (let guard = 0; guard < 400; guard++) {
      r += dRow
      c += dCol
      if (r < 0 || r >= rows.length) return
      const row = rows[r]!
      if (dRow !== 0) c = Math.min(Math.max(c, 0), row.cells.length - 1)
      if (c < 0 || c >= row.cells.length) return
      // Al bajar o subir se busca el asiento más cercano en esa fila.
      let target = row.cells[c]
      if (!target && dRow !== 0) {
        for (let offset = 1; offset < row.cells.length && !target; offset++) target = row.cells[c - offset] ?? row.cells[c + offset]
      }
      if (target) {
        pendingFocus.current = target.id
        if (target.id === focusId) grid.current?.querySelector<HTMLElement>(`[data-seat="${CSS.escape(target.id)}"]`)?.focus()
        setFocusId(target.id)
        return
      }
    }
  }

  function onKey(event: KeyboardEvent, rowIndex: number, cellIndex: number) {
    const moves: Record<string, [number, number]> = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }
    const step = moves[event.key]
    if (step) {
      event.preventDefault()
      move(rowIndex, cellIndex, step[0], step[1])
    }
  }

  return (
    <div ref={frame} className={cx(styles.frame, fullscreen && styles.fullscreen)}>
      <div className={styles.toolbar}>
        <ul className={styles.legend} role="list" aria-label="Simbología">
          <li><span className={cx(styles.seat, styles.key, styles.available)} aria-hidden="true" /> Disponible</li>
          <li><span className={cx(styles.seat, styles.key, styles.selected)} aria-hidden="true" /> Tu selección</li>
          <li><span className={cx(styles.seat, styles.key, styles.taken)} aria-hidden="true" /> Ocupado</li>
          {hasAccessible && <li><span className={cx(styles.seat, styles.key, styles.available, styles.accessible)} aria-hidden="true"><Accessibility /></span> Silla de ruedas</li>}
        </ul>
        <div className={styles.zoom} role="group" aria-label="Acercamiento">
          <button type="button" disabled={zoom <= MIN_ZOOM} aria-label="Alejar" onClick={() => step(-1)}><Minus size={16} /></button>
          <span aria-live="polite">{Math.round(zoom * 100)} %</span>
          <button type="button" disabled={zoom >= MAX_ZOOM} aria-label="Acercar" onClick={() => step(1)}><Plus size={16} /></button>
          <button type="button" aria-label="Ajustar la sala al ancho" title="Ajustar al ancho" onClick={fit}><ScanLine size={16} /></button>
          <button type="button" aria-pressed={fullscreen} aria-label={fullscreen ? 'Salir de pantalla completa' : 'Ver en pantalla completa'}
            title={fullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'} onClick={() => void toggleFullscreen()}>
            {fullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
        </div>
      </div>
      <div ref={scroller} className={styles.scroller}>
        <div ref={room} className={cx(styles.room, zoom < 0.75 && styles.compact)} style={{ '--zoom': zoom } as CSSProperties}>
          <div className={styles.screen} aria-hidden="true">PANTALLA</div>
          {columnGuide}
          <div ref={grid} role="grid" aria-label="Asientos de la sala" className={styles.rows}>
            {layout.rows.map((row, rowIndex) => (
              <div key={row.label} role="row" className={styles.row}>
                <span className={styles.rowLabel} role="rowheader">{row.label}</span>
                {row.cells.map((cell, cellIndex) => {
                  if (!cell) return <span key={`${row.label}-gap-${cellIndex}`} className={styles.gap} role="presentation" />
                  const state = stateOf(cell)
                  const off = disabled(cell)
                  return (
                    <span key={cell.id} role="gridcell">
                      <button type="button" className={cx(styles.seat, styles[state], styles[cell.kind])} data-seat={cell.id}
                        tabIndex={tabTarget === cell.id ? 0 : -1} aria-label={label(cell)} aria-pressed={state === 'selected'}
                        aria-disabled={off || undefined}
                        onFocus={() => setFocusId(cell.id)} onKeyDown={event => onKey(event, rowIndex, cellIndex)}
                        onClick={() => { if (!off) onToggle(cell) }}>
                        {/* El número facilita ubicarse; los lugares especiales conservan su ícono. */}
                        {cell.kind === 'accessible'
                          ? <Accessibility aria-hidden="true" />
                          : <span className={styles.number} aria-hidden="true">{seatNumber(row.label, cell)}</span>}
                      </button>
                    </span>
                  )
                })}
                <span className={styles.rowLabel} aria-hidden="true">{row.label}</span>
              </div>
            ))}
          </div>
          {columnGuide}
        </div>
      </div>
    </div>
  )
}
