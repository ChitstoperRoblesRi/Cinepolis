/**
 * Selector de cines. Se pueden elegir varios complejos de una misma ciudad, o ninguno.
 * Al marcar un cine de otra ciudad, la selección cambia a esa ciudad.
 * En la Dulcería (`singleComplex`) se elige uno solo. Puede abrirse filtrado (`pickerFilter`), por ejemplo
 * con los cines que tienen IMAX o los que venden un producto.
 * Está en `App` para abrirse desde cualquier vista (barra, buscador o al elegir una película).
 */
import { useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { Check, MapPin, Search, X } from 'lucide-react'
import BaseDialog from '@/shared/ui/BaseDialog'
import { useAppStore } from '@/app/stores/app'
import { useServices } from '@/app/services'
import { confirmComplexChange } from '@/features/checkout/orderGuard'
import { normalizeText } from '@/shared/lib/text'
import { cx } from '@/shared/lib/cx'
import type { Complex } from '@/domain/models'
import ComplexName from '@/shared/ui/ComplexName'
import FavoriteButton from '@/features/account/FavoriteButton'
import { favoritesFirst, useFavoriteComplexIds } from '@/features/account/favoriteComplexes'
import styles from './ComplexPicker.module.css'

export default function ComplexPicker() {
  const open = useAppStore(state => state.pickerOpen)
  const complexes = useAppStore(state => state.complexes)
  const selectedComplexIds = useAppStore(state => state.selectedComplexIds)
  const selectedCity = useAppStore(state => state.selectedCity)
  const pendingPath = useAppStore(state => state.pendingPath)
  const filter = useAppStore(state => state.pickerFilter)
  const single = useAppStore(state => state.singleComplex)
  const { complexById, selectComplexes, closePicker } = useAppStore(state => state)
  const { checkout } = useServices()
  const navigate = useNavigate()
  const searchInput = useRef<HTMLInputElement>(null)

  const [draft, setDraft] = useState<string[]>([])
  const [term, setTerm] = useState('')
  const [switchedTo, setSwitchedTo] = useState<string | null>(null)
  /** Ciudad que va primero en la lista. Se fija al abrir para que la lista no se mueva mientras se elige. */
  const [firstCity, setFirstCity] = useState<string | null>(null)

  // Al abrir, el borrador parte de la selección actual.
  const [wasOpen, setWasOpen] = useState(false)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      const allowed = selectedComplexIds.filter(id => !filter || filter.only.includes(id))
      setDraft(single ? allowed.slice(0, 1) : allowed)
      setFirstCity(selectedCity)
      setTerm('')
      setSwitchedTo(null)
    }
  }

  const draftCity = complexById(draft[0] ?? '')?.city ?? null

  const favoriteIds = useFavoriteComplexIds()
  /**
   * Ciudades con sus cines que coinciden con la búsqueda (por nombre del cine o de la ciudad). Primero las ciudades con
   * cines favoritos (sus favoritos arriba), después la ciudad ya elegida y luego las demás.
   */
  const cities = useMemo(() => {
    const query = normalizeText(term)
    const groups = new Map<string, Complex[]>()
    for (const complex of complexes) {
      if (filter && !filter.only.includes(complex.id)) continue
      if (query && !normalizeText(`${complex.name} ${complex.city} ${complex.formats.map(format => format.name).join(' ')}`).includes(query)) continue
      groups.set(complex.city, [...(groups.get(complex.city) ?? []), complex])
    }
    return favoritesFirst([...groups].sort(([a], [b]) => Number(b === firstCity) - Number(a === firstCity)), favoriteIds)
  }, [complexes, term, firstCity, filter, favoriteIds])

  function toggle(complex: Complex, checked: boolean) {
    if (single) {
      if (checked) setDraft([complex.id])
      setSwitchedTo(null)
      return
    }
    if (!checked) {
      setDraft(draft.filter(id => id !== complex.id))
      return
    }
    if (draftCity && draftCity !== complex.city) {
      setDraft([complex.id])
      setSwitchedTo(complex.city)
      return
    }
    setDraft([...draft, complex.id])
  }

  function selectCity(list: Complex[]) {
    if (draftCity !== list[0]?.city) setSwitchedTo(draftCity ? list[0]?.city ?? null : null)
    setDraft(list.map(complex => complex.id))
  }

  const continuing = Boolean(pendingPath)
  const continueLabel = pendingPath?.startsWith('/peliculas') ? 'Ver horarios' : pendingPath?.startsWith('/cartelera') ? 'Ver cartelera' : 'Continuar'
  const applyLabel = !draft.length
    ? (continuing ? (single ? 'Elige un cine' : 'Elige al menos un cine') : 'Ver todos los cines')
    : (continuing ? continueLabel : 'Aplicar')

  async function apply() {
    if (continuing && !draft.length) return
    // Con boletos en el carrito, elegir otro cine pide confirmar en este momento y cancela el carrito.
    if (!await confirmComplexChange(draft, checkout)) return
    const then = pendingPath
    selectComplexes(draft)
    closePicker()
    if (then && draft.length) void navigate(then)
  }

  return (
    <BaseDialog open={open} label={single ? 'Elige tu cine' : 'Elige tus cines'} onClose={closePicker} header={<h2>{single ? 'Elige tu cine' : 'Elige tus cines'}</h2>}
      footer={(
        <div className={styles.footer}>
          <p className={styles.status}>
            {draft.length
              ? <><Check size={16} aria-hidden="true" /> {draft.length} {draft.length === 1 ? 'cine' : 'cines'} en {draftCity}</>
              : 'Sin cines elegidos'}
          </p>
          {draft.length > 0 && (
            <button type="button" className="btn btn-ghost btn-small" onClick={() => { setDraft([]); setSwitchedTo(null) }}>Quitar todos</button>
          )}
          <button type="button" className="btn btn-primary" disabled={continuing && !draft.length} onClick={() => void apply()}>{applyLabel}</button>
        </div>
      )}>
      <div className={styles.searchArea}>
        <label className={styles.search}>
          <Search size={19} aria-hidden="true" />
          <span className="visually-hidden">Buscar por cine, ciudad o formato</span>
          <input ref={searchInput} value={term} onChange={event => setTerm(event.target.value)} type="search" placeholder="Busca por cine, ciudad o formato" autoComplete="off" />
          {term && (
            <button type="button" className={styles.clear} aria-label="Borrar búsqueda" onClick={() => { setTerm(''); searchInput.current?.focus() }}><X size={16} /></button>
          )}
        </label>
        {filter?.reason && <p className="notice" role="status">{filter.reason}</p>}
        {single
          ? <p className={styles.help}>En la Dulcería compras en un solo cine: elige dónde recogerás tu pedido.</p>
          : continuing && !filter
            ? <p className="notice">Elige dónde quieres verla para mostrarte los horarios.</p>
            : <p className={styles.help}>Puedes elegir varios cines de una misma ciudad para comparar horarios.</p>}
        {switchedTo && <p className="notice notice-warning" role="status">Cambiamos a {switchedTo}: solo puedes elegir cines de una ciudad a la vez.</p>}
      </div>

      {!cities.length && <p className={`muted ${styles.empty}`}>{term ? `No encontramos cines ni ciudades con «${term}».` : 'No hay cines disponibles.'}</p>}
      {cities.map(([city, list]) => (
        <fieldset key={city} className={cx(styles.city, city === draftCity && styles.current)}>
          <legend>
            <MapPin size={15} aria-hidden="true" /> {city}
            {list.length > 1 && !single && <button type="button" className={styles.all} onClick={() => selectCity(list)}>Elegir todos</button>}
          </legend>
          {list.map(complex => (
            <div key={complex.id} className={styles.optionRow}>
            <label className={cx(styles.option, draft.includes(complex.id) && styles.checked)}>
              <input type={single ? 'radio' : 'checkbox'} name={single ? 'cine' : undefined} checked={draft.includes(complex.id)} onChange={event => toggle(complex, event.target.checked)} />
              <span className={styles.copy}>
                <strong><ComplexName complex={complex} /></strong>
                {complex.formats.length > 0 && (
                  <span className={styles.formats}>
                    {complex.formats.map(format => <span key={format.code} className={styles.format}>{format.name}</span>)}
                  </span>
                )}
              </span>
              {!single && draftCity && city !== draftCity && <small className={styles.switch}>Cambiar a esta ciudad</small>}
            </label>
            <FavoriteButton kind="complex" item={{ id: complex.id, name: complex.name }} className={styles.favorite} />
            </div>
          ))}
        </fieldset>
      ))}
    </BaseDialog>
  )
}
