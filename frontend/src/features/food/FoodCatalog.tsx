/**
 * Catálogo de dulcería: categorías, productos y personalización.
 * Es el mismo en la pestaña Dulcería y en el paso de alimentos de la compra de boletos;
 * cada vista decide qué hacer con el producto elegido (carrito o compra en curso).
 * Sin cine (`browseComplexIds`) muestra el menú de varios cines juntos y, al elegir un producto, pide el cine.
 * Con sesión de socio, sus favoritos van primero: categoría «Favoritos» (y su sección al inicio de «Todo») y, dentro
 * de cada categoría, antes que los demás productos.
 */
import { useEffect, useRef, useState } from 'react'
import { Search, X } from 'lucide-react'
import ProductGrid from './ProductGrid'
import ProductCustomizer from './ProductCustomizer'
import StateView from '@/shared/ui/StateView'
import { useProducts, useProductsIn } from '@/app/queries'
import { useAppStore } from '@/app/stores/app'
import { useMemberData } from '@/features/account/memberData'
import { toast } from '@/shared/feedback'
import { normalizeText } from '@/shared/lib/text'
import { inCategories, isComboProduct } from './selection'
import { classicMenu } from './browse'
import type { CartLine } from '@/app/stores/cart'
import type { Product } from '@/domain/models'
import styles from './FoodCatalog.module.css'

interface Props {
  complexId: string | null
  /** Sin cine elegido: se muestra el menú de estos cines y elegir un producto llama a `onNeedComplex`. */
  browseComplexIds?: string[]
  onNeedComplex?: (product: Product, complexIds: string[]) => void
  /** Producto que se abre en cuanto carga el menú del cine (se eligió antes de tener cine). */
  openProductId?: string | null
  onOpened?: () => void
  /** Categorías que no aplican en este contexto. */
  excludeCategories?: string[]
  category: string
  onCategory: (value: string) => void
  onAdd: (line: Omit<CartLine, 'key'>) => void
}

const NONE: string[] = []
/** Valor del botón de categoría de favoritos. */
export const FAVORITES = 'favoritos'

export default function FoodCatalog({ complexId, browseComplexIds = NONE, onNeedComplex, openProductId = null, onOpened, excludeCategories = NONE, category, onCategory, onAdd }: Props) {
  const browsing = !complexId && browseComplexIds.length > 0
  const single = useProducts(complexId)
  const merged = useProductsIn(browsing ? browseComplexIds : NONE)
  // Sin cine, solo el menú clásico; mientras ningún producto llega al mínimo de cines, se sigue cargando.
  const classic = browsing ? classicMenu(merged, browseComplexIds.length) : []
  const products = browsing
    ? { data: classic, loading: merged.isPending || (merged.loadingMore && !classic.length), error: merged.error, refetch: merged.refetch }
    : { data: single.data, loading: single.isPending && Boolean(complexId), error: single.error, refetch: single.refetch }
  const [customizing, setCustomizing] = useState<Product | null>(null)
  const [term, setTerm] = useState('')
  const email = useAppStore(state => state.session.kind === 'customer' ? state.session.email : null)
  const favoriteProducts = useMemberData(email).favoriteProducts
  const favoriteIds = new Set(favoriteProducts.map(product => product.id))

  // El producto elegido antes de tener cine se abre al cargar el menú de ese cine (se ajusta durante el render).
  const [opened, setOpened] = useState<{ id: string; found: boolean } | null>(null)
  // Al quitarse el parámetro se olvida, para poder volver a abrir el mismo producto más tarde.
  if (!openProductId && opened) setOpened(null)
  if (openProductId && !browsing && single.data && opened?.id !== openProductId) {
    const product = single.data.find(item => item.id === openProductId && item.available) ?? null
    setOpened({ id: openProductId, found: Boolean(product) })
    if (product) setCustomizing(product)
  }
  const openedChange = useRef(onOpened)
  useEffect(() => { openedChange.current = onOpened })
  useEffect(() => {
    if (!opened) return
    if (!opened.found) toast('Ese producto no está disponible en este cine. Elige otro del menú.')
    openedChange.current?.()
  }, [opened])

  function choose(product: Product) {
    // Mientras faltan cines por responder, se ofrecen todos: aún no se sabe cuáles venden el producto.
    if (browsing) onNeedComplex?.(product, merged.loadingMore ? browseComplexIds : merged.offeredBy[product.id] ?? [])
    else setCustomizing(product)
  }

  const available = (products.data ?? []).filter(product =>
    (product.available || inCategories(product.category, ['clásicos']) ||
      (product.structure === 'combo' && !isComboProduct(product)) ||
      (complexId === '6' && ['combo micha', 'maxicombo micha mix'].includes(normalizeText(product.name)) &&
        !products.data?.some(other => other.available && normalizeText(other.name) === normalizeText(product.name)))) &&
    !inCategories(product.category, excludeCategories))
  const seen = new Map<string, { label: string; count: number }>()
  for (const product of available) {
    const entry = seen.get(product.category.code) ?? { label: product.category.name, count: 0 }
    entry.count++
    seen.set(product.category.code, entry)
  }
  const favoriteCount = available.filter(product => favoriteIds.has(product.id)).length
  const categories = [
    { value: 'todas', label: 'Todo', count: available.length },
    ...(favoriteCount ? [{ value: FAVORITES, label: 'Favoritos', count: favoriteCount }] : []),
    ...[...seen].map(([value, { label, count }]) => ({ value, label, count }))
  ]
  // Si se quita el último favorito con su categoría abierta, se vuelve a «Todo».
  const current = category === FAVORITES && !favoriteCount ? 'todas' : category
  const query = normalizeText(term)
  const shown = available.filter(product =>
    (current === 'todas' || (current === FAVORITES ? favoriteIds.has(product.id) : product.category.code === current)) &&
    (!query || normalizeText(`${product.name} ${product.description}`).includes(query)))

  // Con «Todo», cada categoría va en su sección y en el mismo orden que los botones; los favoritos, primero.
  const sections = [
    { code: FAVORITES, label: 'Favoritos', items: shown.filter(product => favoriteIds.has(product.id)) },
    ...[...seen].map(([code, { label }]) => ({ code, label, items: shown.filter(product => product.category.code === code) }))
  ].filter(section => section.items.length > 0)

  // Cambiar de cine regresa a todas las categorías; al elegir el primero (desde el menú de todos los cines) se conserva.
  const lastComplex = useRef(complexId)
  const categoryChange = useRef(onCategory)
  useEffect(() => { categoryChange.current = onCategory })
  useEffect(() => {
    if (lastComplex.current === complexId) return
    const hadComplex = lastComplex.current !== null
    lastComplex.current = complexId
    if (hadComplex) categoryChange.current('todas')
  }, [complexId])

  function add(line: Omit<CartLine, 'key'>) {
    onAdd(line)
    setCustomizing(null)
  }

  return (
    <div className={styles.catalog}>
      <div className={styles.bar}>
        <div className="chip-row" role="group" aria-label="Categoría">
          {categories.map(item => (
            <button key={item.value} type="button" className="chip" aria-pressed={current === item.value} onClick={() => onCategory(item.value)}>
              {item.label} <span className={styles.n}>{item.count}</span>
            </button>
          ))}
        </div>
        <label className={styles.search}>
          <Search size={17} aria-hidden="true" />
          <span className="visually-hidden">Buscar en dulcería</span>
          <input value={term} onChange={event => setTerm(event.target.value)} type="search" placeholder="Buscar producto" autoComplete="off" />
          {term && <button type="button" className={styles.clear} aria-label="Borrar búsqueda" onClick={() => setTerm('')}><X size={14} /></button>}
        </label>
      </div>

      {browsing && merged.loadingMore && <p className={`muted ${styles.more}`} role="status">Cargando el menú de más cines…</p>}
      <StateView loading={products.loading} error={products.error} empty={!shown.length} skeleton="cards"
        emptyTitle={term ? `No hay productos con «${term}»` : 'No hay productos en esta categoría'} onRetry={() => void products.refetch()}>
        {current === 'todas'
          ? (
            <div className={styles.sections}>
              {sections.map(section => (
                <section key={section.code} aria-labelledby={`dulceria-${section.code}`}>
                  <h2 id={`dulceria-${section.code}`} className={styles.sectionTitle}>{section.label}</h2>
                  <ProductGrid products={section.items} onChoose={choose} hidePrice={browsing} complexId={complexId} favoriteIds={favoriteIds} />
                </section>
              ))}
            </div>
          )
          : <ProductGrid products={shown} onChoose={choose} hidePrice={browsing} complexId={complexId} favoriteIds={favoriteIds} />}
      </StateView>

      <ProductCustomizer product={customizing} onClose={() => setCustomizing(null)} onAdd={add} />
    </div>
  )
}
