/** Grupos de filtros con casillas y conteo de funciones. Lo usan la cartelera y el botón «Filtros». */
import { FILTER_GROUPS, type FilterGroup, type FilterOption, type ScreeningFilters } from './filters'
import { cx } from '@/shared/lib/cx'
import styles from './FilterPanel.module.css'

interface Props {
  facets: Record<FilterGroup, FilterOption[]>
  filters: ScreeningFilters
  onToggle: (group: FilterGroup, value: string, checked: boolean) => void
  /** En columnas cuando hay espacio (diálogo o pantallas medianas). */
  columns?: boolean
}

export default function FilterPanel({ facets, filters, onToggle, columns = false }: Props) {
  return (
    <div className={cx(styles.panel, columns && styles.columns)}>
      {FILTER_GROUPS.map(group => (
        <fieldset key={group.key} className={styles.group}>
          <legend>{group.title}</legend>
          {facets[group.key].map(option => {
            const checked = filters[group.key].includes(option.value)
            const off = !option.count && !checked
            return (
              <label key={option.value} className={cx(styles.check, checked && styles.checked, off && styles.off)}>
                <input type="checkbox" checked={checked} disabled={off} onChange={event => onToggle(group.key, option.value, event.target.checked)} />
                <span className={styles.text}>{option.label}{option.hint && <small>{option.hint}</small>}</span>
                <span className={styles.count} aria-label={`${option.count} funciones`}>{option.count}</span>
              </label>
            )
          })}
          {!facets[group.key].length && <p className={`muted ${styles.none}`}>Sin opciones este día.</p>}
        </fieldset>
      ))}
    </div>
  )
}
