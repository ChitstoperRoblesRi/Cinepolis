/**
 * Dulcería. Se compra en un solo cine: mientras la vista está abierta la barra y el selector admiten uno solo
 * (al entrar se quitan los demás), y con boletos en el carrito el cine es el de esos boletos.
 * Sin cine elegido se muestra el menú de todos los cines tradicionales; al elegir un producto se pide el cine
 * (solo los que lo venden) y después se abre su personalización.
 * No se pide folio: cada compra tiene su código QR, que sirve para recoger, y se pueden comprar productos solos.
 */
import { useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router'
import { MapPin, ShoppingBag } from 'lucide-react'
import FoodCatalog from './FoodCatalog'
import OrderPanel from '@/features/checkout/OrderPanel'
import ComplexName from '@/shared/ui/ComplexName'
import { sellsFoodFor } from '@/features/checkout/sameDay'
import { appStore, useAppStore } from '@/app/stores/app'
import { cartStore, lineKey, type CartLine } from '@/app/stores/cart'
import { setOrderItems, useActiveOrder } from '@/features/checkout/activeOrder'
import { confirmAction, toast } from '@/shared/feedback'
import { useQueryParam } from '@/features/billboard/filters'
import type { Product } from '@/domain/models'
import styles from './FoodView.module.css'

/** Coleccionables: la misma Dulcería, solo con los artículos promocionales (palomeras, vasos y cubetas). */
const COLLECTIBLES = ['promocionales']

export default function FoodView({ collectibles = false }: { collectibles?: boolean }) {
  const base = collectibles ? '/coleccionables' : '/dulceria'
  const primary = useAppStore(state => state.primaryComplex)
  const askForComplexes = useAppStore(state => state.askForComplexes)
  const complexes = useAppStore(state => state.complexes)
  const traditionalIds = useMemo(() => complexes.filter(item => item.kind === 'traditional').map(item => item.id), [complexes])
  const [productId, setProductId] = useQueryParam('producto', '')
  const navigate = useNavigate()
  const [category, setCategory] = useQueryParam('categoria', 'todas')

  // Se compra en un solo cine: al entrar a la Dulcería solo queda elegido el primero y no se pueden agregar más.
  useEffect(() => {
    appStore.getState().setSingleComplex(true)
    return () => appStore.getState().setSingleComplex(false)
  }, [])

  /** Producto elegido sin cine: el selector muestra solo los cines que lo venden y luego se abre el producto. */
  function needComplex(product: Product, complexIds: string[]) {
    if (!complexIds.length) {
      toast(`${product.name} está agotado en todos los cines.`)
      return
    }
    askForComplexes(`${base}?producto=${encodeURIComponent(product.id)}`, { only: complexIds, reason: `Solo mostramos los cines donde puedes pedir ${product.name}.` })
  }

  // Con boletos en el carrito, el cine es el de esos boletos; si no, el primero elegido.
  const order = useActiveOrder()
  const complex = useAppStore(state => order ? state.complexById(order.complexId) ?? null : primary)
  const complexId = complex?.id ?? null
  // Los alimentos solo acompañan boletos de hoy; con boletos de otro día van al carrito de dulcería.
  const withTickets = order && order.complexId === complexId && sellsFoodFor(order, complex?.timeZone) ? order : null

  async function add(line: Omit<CartLine, 'key'>) {
    if (!complexId) return
    // Con boletos del mismo cine, todo va en esa misma compra (también los artículos promocionales).
    if (withTickets) {
      const key = lineKey(line)
      const existing = withTickets.items.find(item => item.key === key)
      setOrderItems(existing
        ? withTickets.items.map(item => item.key === key ? { ...item, quantity: Math.min(10, item.quantity + line.quantity) } : item)
        : [...withTickets.items, { ...line, key }])
      toast(`${line.name} agregado a tu compra de boletos.`)
      return
    }
    if (!cartStore.getState().canAdd(complexId)) {
      const ok = await confirmAction({
        title: 'Cambiar de complejo',
        text: 'Tu carrito tiene productos de otro complejo. Si continúas, se vaciará.',
        confirmLabel: 'Vaciar y agregar'
      })
      if (!ok) return
    }
    cartStore.getState().add(complexId, line)
    toast(`${line.name} agregado al carrito.`)
  }

  return (
    <div className="container page">
      <p className="eyebrow">{collectibles ? 'Alimentos' : 'Dulcería'}</p>
      <h1 className="page-title">{collectibles ? 'Coleccionables' : 'Pide antes de llegar'}</h1>
      <p className="page-lead">
        {collectibles
          ? 'Palomeras, vasos y cubetas de tus películas favoritas, con palomitas o bebida. Las existencias dependen de cada cine.'
          : 'Arma tu pedido y recógelo en el mostrador de tu cine mostrando el código QR de tu compra. También puedes comprar alimentos sin boletos.'}
      </p>

      <div className={styles.layout}>
        <section className={styles.main} aria-label="Productos">
          {complex
            ? (
              <>
                <p className={`muted ${styles.where}`}>
                  <MapPin size={16} aria-hidden="true" /> Menú de <strong><ComplexName complex={complex} /></strong>
                </p>
                <FoodCatalog category={category} onCategory={setCategory} complexId={complex.id} onlyCategories={collectibles ? COLLECTIBLES : undefined} onAdd={line => void add(line)}
                  openProductId={productId || null} onOpened={() => setProductId('')} />
              </>
            )
            : (
              <>
                <div className={`notice ${styles.browse}`}>
                  <MapPin size={18} aria-hidden="true" />
                  <span>Estás viendo los productos de todos nuestros cines. Al agregar uno te pediremos el cine donde lo recogerás; precios y existencias dependen de cada cine.</span>
                  <button type="button" className="btn btn-small btn-secondary" onClick={() => askForComplexes()}>Elegir cine</button>
                </div>
                <FoodCatalog category={category} onCategory={setCategory} complexId={null} browseComplexIds={traditionalIds} onlyCategories={collectibles ? COLLECTIBLES : undefined}
                  onNeedComplex={needComplex} onAdd={line => void add(line)} />
              </>
            )}
        </section>

        <aside className={`card ${styles.order}`} aria-labelledby="tu-pedido">
          <h2 id="tu-pedido"><ShoppingBag size={20} aria-hidden="true" /> Tu pedido</h2>
          {/* El mismo «Tu pedido» del carrito: película, asientos editables, alimentos y total. */}
          <OrderPanel go={path => void navigate(path)} empty={null} />
        </aside>
      </div>
    </div>
  )
}
