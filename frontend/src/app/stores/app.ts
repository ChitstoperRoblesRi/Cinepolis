import { createStore, useStore } from 'zustand'
import type { Complex, ComplexFormat, Limits, Session } from '@/domain/models'
import { local } from '@/shared/lib/storage'

const SELECTED_KEY = 'cp-selected-complexes'

/** Resultado de agregar un cine: si era de otra ciudad (o solo se admite uno), la selección se reemplaza. */
export type ComplexChange = 'added' | 'already' | 'switched-city' | 'replaced'

/** Opciones del selector de cines al abrirlo. */
export interface PickerOptions {
  /** Solo se ofrecen estos cines (por ejemplo, los que tienen IMAX o los que venden un producto). */
  only?: string[] | null
  /** Por qué se filtró la lista, para explicarlo arriba de ella. */
  reason?: string | null
}

/** Valores derivados de los complejos y la selección. Se recalculan solo cuando cambian, para que las vistas no se redibujen de más. */
interface Derived {
  selectedComplexes: Complex[]
  selectedComplexIds: string[]
  primaryComplex: Complex | null
  selectedCity: string | null
  /**
   * Cines cuyas funciones se muestran en el inicio, la cartelera y la película: el cine destacado en la barra
   * (`focusedComplexId`) o, si no hay, todos los elegidos.
   */
  viewComplexIds: string[]
  /** Para explorar la cartelera: los cines que se muestran o, si no hay elegidos, todos. */
  browseComplexIds: string[]
  /** Formatos de todos los complejos, sin repetir, en el orden en que los envía el servidor. */
  allFormats: ComplexFormat[]
  /** Formatos de los cines que se muestran (`browseComplexIds`): los filtros de funciones solo ofrecen estos. */
  viewFormats: ComplexFormat[]
}

export interface AppState extends Derived {
  complexes: Complex[]
  limits: Limits
  session: Session
  selectedIds: string[]
  /** Selector de cines: se abre desde la barra, el buscador o al elegir una película sin cine. */
  pickerOpen: boolean
  /** Ruta a la que se continúa al elegir cines, por ejemplo la película que se quería ver. */
  pendingPath: string | null
  /** Filtro del selector abierto; `null` muestra todos los cines. */
  pickerFilter: { only: string[]; reason: string | null } | null
  /** Solo se admite un cine (en la Dulcería, porque se compra en un solo lugar). */
  singleComplex: boolean
  /** Cine destacado en la barra: se muestran solo sus funciones hasta tocarlo de nuevo. No se guarda. */
  focusedComplexId: string | null
  /** Película cuya sinopsis está abierta (slug), como «Ver sinopsis» de cinepolis.com; `null` si no hay ventana. */
  synopsisSlug: string | null

  setComplexes: (list: Complex[], limits: Limits) => void
  /** Completa los formatos de cada cine cuando el servidor no los envía con el cine (se deducen de la cartelera). */
  setComplexFormats: (formats: Record<string, ComplexFormat[]>) => void
  setSession: (session: Session) => void
  selectComplexes: (ids: string[]) => void
  addComplex: (id: string) => ComplexChange
  removeComplex: (id: string) => void
  complexById: (id: string) => Complex | undefined
  askForComplexes: (then?: string | null, options?: PickerOptions) => void
  closePicker: () => void
  /** Lo activa la vista que admite un solo cine mientras está abierta; al activarlo queda solo el primero. */
  setSingleComplex: (on: boolean) => void
  showSynopsis: (slug: string | null) => void
  /** Destaca un cine de la barra (solo sus funciones) o, si ya lo estaba, vuelve a mostrar todos los elegidos. */
  toggleFocus: (id: string) => void
  /** Olvida los cines elegidos y el enfocado, y cierra el selector: como una visita nueva. */
  resetSelection: () => void
}

function derive(complexes: Complex[], selectedIds: string[], focusedId: string | null = null): Derived {
  const selectedComplexes = complexes.filter(complex => selectedIds.includes(complex.id))
  const selectedComplexIds = selectedComplexes.map(complex => complex.id)
  const viewComplexIds = focusedId && selectedComplexIds.includes(focusedId) ? [focusedId] : selectedComplexIds
  const primaryComplex = selectedComplexes[0] ?? null
  const seen = new Map<string, ComplexFormat>()
  for (const complex of complexes) for (const format of complex.formats) if (!seen.has(format.code)) seen.set(format.code, format)
  const browseComplexIds = viewComplexIds.length ? viewComplexIds : complexes.map(complex => complex.id)
  const inView = new Map<string, ComplexFormat>()
  for (const complex of complexes) {
    if (!browseComplexIds.includes(complex.id)) continue
    for (const format of complex.formats) if (!inView.has(format.code)) inView.set(format.code, format)
  }
  return {
    selectedComplexes,
    selectedComplexIds,
    primaryComplex,
    selectedCity: primaryComplex?.city ?? null,
    viewComplexIds,
    browseComplexIds,
    viewFormats: [...inView.values()],
    allFormats: [...seen.values()].sort((a, b) => Number(a.kind === 'projection') - Number(b.kind === 'projection'))
  }
}

/**
 * Datos de arranque, cines elegidos y sesión. Solo guarda en el navegador la preferencia de cines.
 * Se pueden elegir varios cines, siempre de una misma ciudad, o ninguno; en la Dulcería, solo uno (`singleComplex`).
 */
export function createAppStore() {
  return createStore<AppState>((set, get) => {
    /** Deja solo cines existentes y de una misma ciudad (la del primero); en modo de un solo cine, solo el primero. */
    function sanitize(ids: string[]) {
      const known = [...new Set(ids)].map(id => get().complexById(id)).filter(complex => complex !== undefined)
      const city = known[0]?.city
      const list = known.filter(complex => complex.city === city).map(complex => complex.id)
      return get().singleComplex ? list.slice(0, 1) : list
    }

    function persist(ids: string[]) {
      const selectedIds = sanitize(ids)
      local.set(SELECTED_KEY, selectedIds)
      set({ selectedIds, ...derive(get().complexes, selectedIds, get().focusedComplexId) })
    }

    const selectedIds = local.get<string[]>(SELECTED_KEY, [])
    return {
      complexes: [],
      limits: { maxSeatsPerPurchase: 10, scheduleDays: 14, cancelMinutesBefore: 60 },
      session: { kind: 'guest', email: null, displayName: null, csrfToken: null },
      selectedIds,
      pickerOpen: false,
      pendingPath: null,
      pickerFilter: null,
      singleComplex: false,
      focusedComplexId: null,
      synopsisSlug: null,
      ...derive([], selectedIds),

      setComplexes(list, limits) {
        set({ complexes: list, limits })
        const ids = sanitize(get().selectedIds)
        set({ selectedIds: ids, ...derive(list, ids, get().focusedComplexId) })
      },
      setComplexFormats(formats) {
        const complexes = get().complexes.map(complex => {
          const found = formats[complex.id]
          return complex.formats.length || !found?.length ? complex : { ...complex, formats: found }
        })
        set({ complexes, ...derive(complexes, get().selectedIds, get().focusedComplexId) })
      },
      setSession(session) {
        set({ session })
      },
      selectComplexes(ids) {
        persist(ids)
      },
      addComplex(id) {
        const complex = get().complexById(id)
        const { selectedIds, selectedCity } = get()
        if (!complex || selectedIds.includes(id)) return 'already'
        if (get().singleComplex && selectedIds.length) {
          persist([id])
          return 'replaced'
        }
        if (selectedCity && selectedCity !== complex.city) {
          persist([id])
          return 'switched-city'
        }
        persist([...selectedIds, id])
        return 'added'
      },
      removeComplex(id) {
        persist(get().selectedIds.filter(item => item !== id))
      },
      complexById(id) {
        return get().complexes.find(complex => complex.id === id)
      },
      askForComplexes(then = null, options = {}) {
        const pickerFilter = options.only ? { only: options.only, reason: options.reason ?? null } : null
        set({ pendingPath: then, pickerFilter, pickerOpen: true })
      },
      closePicker() {
        set({ pickerOpen: false, pendingPath: null, pickerFilter: null })
      },
      resetSelection() {
        set({ focusedComplexId: null, pickerOpen: false, pendingPath: null, pickerFilter: null })
        persist([])
      },
      toggleFocus(id) {
        const focused = get().focusedComplexId === id ? null : id
        set({ focusedComplexId: focused, ...derive(get().complexes, get().selectedIds, focused) })
      },
      showSynopsis(slug) {
        set({ synopsisSlug: slug })
      },
      setSingleComplex(on) {
        if (get().singleComplex === on) return
        set({ singleComplex: on })
        if (on && get().selectedIds.length > 1) persist(get().selectedIds)
      }
    }
  })
}

export const appStore = createAppStore()

/** Lee una parte del estado; la vista se redibuja solo cuando esa parte cambia. */
export function useAppStore<T>(selector: (state: AppState) => T): T {
  return useStore(appStore, selector)
}
