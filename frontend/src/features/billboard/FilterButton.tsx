/**
 * Botón «Filtros» junto a la barra de fechas: abre los filtros en un diálogo y aplica los cambios al momento.
 * Las opciones salen de las funciones del día que muestra la página.
 */
import { useState } from 'react'
import { SlidersHorizontal } from 'lucide-react'
import FilterPanel from './FilterPanel'
import { FILTER_GROUPS, facetOptions, knownOptions, matchesFilters, type FilterGroup, type FilterOption, type useScreeningFilters } from './filters'
import BaseDialog from '@/shared/ui/BaseDialog'
import { useAppStore } from '@/app/stores/app'
import type { Screening } from '@/domain/models'
import styles from './FilterButton.module.css'

interface Props {
  /** Funciones del día, sin filtrar. */
  screenings: Screening[]
  timeZone: string
  state: ReturnType<typeof useScreeningFilters>
}

export default function FilterButton({ screenings, timeZone, state }: Props) {
  const [open, setOpen] = useState(false)
  // Tipos de sala de los cines que se muestran (el destacado o los elegidos), no de todos.
  const viewFormats = useAppStore(state => state.viewFormats)
  const allFormats = useAppStore(app => app.allFormats)
  const { filters, activeCount, toggle, clear } = state
  const formatName = (code: string) => allFormats.find(format => format.code === code)?.name ?? code
  const facets = Object.fromEntries(FILTER_GROUPS.map(group => [group.key, facetOptions(screenings, filters, group.key, timeZone, formatName, knownOptions(group.key, viewFormats))])) as Record<FilterGroup, FilterOption[]>
  const results = screenings.filter(item => matchesFilters(item, filters, timeZone)).length

  return (
    <>
      <button type="button" className={styles.button} aria-haspopup="dialog" aria-pressed={activeCount > 0} onClick={() => setOpen(true)}>
        <SlidersHorizontal size={18} aria-hidden="true" /> <span className={styles.text}>Filtros</span>
        {activeCount > 0 && <span className={styles.badge} aria-label={`${activeCount} aplicados`}>{activeCount}</span>}
      </button>
      <BaseDialog open={open} label="Filtros" onClose={() => setOpen(false)} size="large"
        header={<h2 className={styles.title}><SlidersHorizontal size={20} aria-hidden="true" /> Filtros</h2>}
        footer={(
          <div className={styles.footer}>
            <button type="button" className="btn btn-ghost" disabled={!activeCount} onClick={clear}>Quitar todos</button>
            <button type="button" className="btn btn-primary" onClick={() => setOpen(false)}>
              Ver {results} {results === 1 ? 'función' : 'funciones'}
            </button>
          </div>
        )}>
        <p className="muted">Marca varias opciones a la vez.</p>
        <FilterPanel facets={facets} filters={filters} onToggle={toggle} columns />
      </BaseDialog>
    </>
  )
}
