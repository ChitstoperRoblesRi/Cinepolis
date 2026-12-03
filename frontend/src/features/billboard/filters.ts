import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router'
import type { ComplexFormat, Movie, Screening } from '@/domain/models'
import { formatTime } from '@/shared/lib/datetime'

/**
 * Un parámetro de la URL como estado: la vista se puede compartir y "Atrás" funciona.
 * Cambiarlo reemplaza la entrada del historial y no mueve el desplazamiento de la página.
 */
export function useQueryParam(name: string, fallback: string): [string, (value: string) => void] {
  const [params, setParams] = useSearchParams()
  const raw = params.get(name)
  const set = useCallback((value: string) => {
    // Sin cambio no se navega: una navegación de más podría reemplazar otros parámetros recién agregados.
    if ((raw || fallback) === value) return
    setParams(prev => {
      const next = new URLSearchParams(prev)
      if (value === fallback) next.delete(name)
      else next.set(name, value)
      return next
    }, { replace: true, preventScrollReset: true })
  }, [name, fallback, raw, setParams])
  return [raw || fallback, set]
}

/** Varios valores en un parámetro de la URL, separados por comas: `?sala=imax,4dx`. */
export function useQueryList(name: string): [string[], (values: string[]) => void] {
  const [params, setParams] = useSearchParams()
  const raw = params.get(name)
  const set = useCallback((values: string[]) => {
    setParams(prev => {
      const next = new URLSearchParams(prev)
      if (values.length) next.set(name, [...new Set(values)].join(','))
      else next.delete(name)
      return next
    }, { replace: true, preventScrollReset: true })
  }, [name, setParams])
  return [raw ? raw.split(',').filter(Boolean) : [], set]
}

export const CATEGORIES = [
  { value: 'todas', label: 'Todas' },
  { value: 'now-showing', label: 'En cartelera' },
  { value: 'premiere', label: 'Estreno' },
  { value: 'presale', label: 'Preventa' },
  { value: 'coming-soon', label: 'Próximamente' },
  { value: 'events', label: 'Eventos especiales' }
] as const

export function matchesCategory(movie: Movie, category: string) {
  if (category === 'todas') return movie.stage !== 'coming-soon' || movie.isSpecialEvent
  if (category === 'events') return movie.isSpecialEvent
  return movie.stage === category && (category === 'coming-soon' || !movie.isSpecialEvent)
}

/** Franjas de horario. La hora se toma en la zona del complejo. */
export const DAYPARTS = [
  { value: 'manana', label: 'Mañana', hint: 'Antes de las 12:00', from: '00:00', to: '12:00' },
  { value: 'mediodia', label: 'Mediodía', hint: 'De 12:00 a 14:59', from: '12:00', to: '15:00' },
  { value: 'tarde', label: 'Tarde', hint: 'De 15:00 a 17:59', from: '15:00', to: '18:00' },
  { value: 'noche', label: 'Noche', hint: 'Desde las 18:00', from: '18:00', to: '24:00' }
] as const

/** Filtros de la cartelera: dentro de un grupo basta con cumplir una opción; entre grupos se deben cumplir todos. */
export interface ScreeningFilters {
  roomTypes: string[]
  projections: string[]
  languages: string[]
  dayparts: string[]
}
export type FilterGroup = keyof ScreeningFilters

export const FILTER_GROUPS: { key: FilterGroup; title: string; param: string }[] = [
  { key: 'roomTypes', title: 'Tipo de sala', param: 'sala' },
  { key: 'projections', title: 'Proyección', param: 'proyeccion' },
  { key: 'languages', title: 'Idioma', param: 'idioma' },
  { key: 'dayparts', title: 'Horario', param: 'horario' }
]

const LABELED: Record<Exclude<FilterGroup, 'dayparts'>, (screening: Screening) => { code: string; name: string }> = {
  roomTypes: screening => screening.room.type,
  projections: screening => screening.projection,
  languages: screening => screening.language
}

function matchesGroup(screening: Screening, group: FilterGroup, values: string[], timeZone: string) {
  if (!values.length) return true
  if (group === 'dayparts') {
    const time = formatTime(screening.startsAt, timeZone)
    return DAYPARTS.some(part => values.includes(part.value) && time >= part.from && time < part.to)
  }
  return values.includes(LABELED[group](screening).code)
}

/** `except` deja fuera un grupo: sirve para contar cuántas funciones daría cada opción de ese grupo. */
export function matchesFilters(screening: Screening, filters: ScreeningFilters, timeZone: string, except?: FilterGroup) {
  return FILTER_GROUPS.every(({ key }) => key === except || matchesGroup(screening, key, filters[key], timeZone))
}

export interface FilterOption {
  value: string
  label: string
  hint?: string
  /** Funciones que quedarían al marcar esta opción, con los demás filtros aplicados. */
  count: number
}

/**
 * Opciones de un grupo a partir de las funciones del día: un catálogo nuevo del backend aparece solo.
 * Una opción marcada que ya no existe ese día se conserva (con 0) para poder desmarcarla.
 */
/** Idiomas que siempre se ofrecen, aunque ese día no haya funciones en ellos (los códigos de la API). */
const KNOWN_LANGUAGES = [{ code: 'es', name: 'Español' }, { code: 'sub', name: 'Subtitulada' }]

/**
 * Opciones que siempre aparecen en cada grupo, como las franjas de horario: si ninguna función las cumple se ven
 * desactivadas en lugar de desaparecer. Tipos de sala y proyecciones salen de los formatos de los cines que se
 * muestran (más el 2D): un cine sin IMAX no ofrece el filtro IMAX.
 */
export function knownOptions(group: FilterGroup, formats: ComplexFormat[]): { code: string; name: string }[] {
  if (group === 'roomTypes') return formats.filter(format => format.kind === 'room-type')
  if (group === 'projections') return [{ code: '2d', name: '2D' }, ...formats.filter(format => format.kind === 'projection' && format.code !== '2d')]
  if (group === 'languages') return KNOWN_LANGUAGES
  return []
}

export function facetOptions(
  screenings: Screening[], filters: ScreeningFilters, group: FilterGroup, timeZone: string, labelOf: (code: string) => string = code => code,
  known: { code: string; name: string }[] = []
): FilterOption[] {
  const pool = screenings.filter(screening => matchesFilters(screening, filters, timeZone, group))
  if (group === 'dayparts') {
    return DAYPARTS.map(part => ({ value: part.value, label: part.label, hint: part.hint, count: pool.filter(item => matchesGroup(item, group, [part.value], timeZone)).length }))
  }
  const options = new Map<string, FilterOption>()
  for (const { code, name } of known) options.set(code, { value: code, label: name, count: 0 })
  for (const screening of screenings) {
    const { code, name } = LABELED[group](screening)
    if (!options.has(code)) options.set(code, { value: code, label: name, count: 0 })
  }
  for (const screening of pool) options.get(LABELED[group](screening).code)!.count++
  for (const value of filters[group]) if (!options.has(value)) options.set(value, { value, label: labelOf(value), count: 0 })
  return [...options.values()]
}

/**
 * Los cuatro filtros de funciones guardados en la URL (`?sala=imax&horario=noche`).
 * Usan los mismos parámetros en la portada, la cartelera y la ficha de película.
 */
export function useScreeningFilters() {
  const [params, setParams] = useSearchParams()
  const read = (name: string) => params.get(name)?.split(',').filter(Boolean) ?? []
  const key = FILTER_GROUPS.map(group => params.get(group.param) ?? '').join('|')
  const filters = useMemo<ScreeningFilters>(() => ({
    roomTypes: read('sala'), projections: read('proyeccion'), languages: read('idioma'), dayparts: read('horario')
  }), [key]) // eslint-disable-line react-hooks/exhaustive-deps
  const activeCount = FILTER_GROUPS.reduce((sum, group) => sum + filters[group.key].length, 0)

  const update = useCallback((change: (next: URLSearchParams) => void) => {
    setParams(prev => {
      const next = new URLSearchParams(prev)
      change(next)
      return next
    }, { replace: true, preventScrollReset: true })
  }, [setParams])

  const toggle = useCallback((group: FilterGroup, value: string, checked: boolean) => update(next => {
    const param = FILTER_GROUPS.find(item => item.key === group)!.param
    const current = next.get(param)?.split(',').filter(Boolean) ?? []
    const values = checked ? [...new Set([...current, value])] : current.filter(item => item !== value)
    if (values.length) next.set(param, values.join(','))
    else next.delete(param)
  }), [update])

  const clear = useCallback(() => update(next => FILTER_GROUPS.forEach(group => next.delete(group.param))), [update])

  return { filters, activeCount, toggle, clear }
}
