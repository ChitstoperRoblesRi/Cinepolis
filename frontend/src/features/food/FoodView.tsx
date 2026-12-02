/**
 * Dulcería. Se compra en un solo cine: mientras la vista está abierta la barra y el selector admiten uno solo
 * (al entrar se quitan los demás), y con boletos en el carrito el cine es el de esos boletos.
 * Sin cine elegido se muestra el menú de todos los cines tradicionales; al elegir un producto se pide el cine
 * (solo los que lo venden) y después se abre su personalización.
 * No se pide folio: cada compra tiene su código QR, que sirve para recoger, y se pueden comprar productos solos.
 */
import { useEffect, useMemo } from 'react'
import { Link } from 'react-router'
import { MapPin, ShoppingBag } from 'lucide-react'
import FoodCatalog from './FoodCatalog'
import EditableOrderLines from './EditableOrderLines'
import ComplexName from '@/shared/ui/ComplexName'
import { appStore, useAppStore } from '@/app/stores/app'
import { cartStore, lineKey, replaceLine, useCartStore, type CartLine } from '@/app/stores/cart'
import { orderEstimate, setOrderItems, useActiveOrder } from '@/features/checkout/activeOrder'
import { confirmAction, toast } from '@/shared/feedback'
import { useQueryParam } from '@/features/billboard/filters'
import { formatMoney } from '@/shared/lib/money'
import type { Product } from '@/domain/models'
import styles from './FoodView.module.css'

export default function FoodView() {
  const primary = useAppStore(state => state.primaryComplex)
  const askForComplexes = useAppStore(state => state.askForComplexes)
  const complexes = useAppStore(state => state.complexes)
  const traditionalIds = useMemo(() => complexes.filter(item => item.kind === 'traditional').map(item => item.id), [complexes])
  const [productId, setProductId] = useQueryParam('producto', '')
  const lines = useCartStore(state => state.lines)
  const cartComplexId = useCartStore(state => state.complexId)
  const estimateCents = useCartStore(state => state.estimateCents)
  const setQuantity = useCartStore(state => state.setQuantity)
  const cartComplex = useAppStore(state => cartComplexId ? state.complexById(cartComplexId) ?? null : null)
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
    askForComplexes(`/dulceria?producto=${encodeURIComponent(product.id)}`, { only: complexIds, reason: `Solo mostramos los cines donde puedes pedir ${product.name}.` })
  }

  // Con boletos en el carrito, el cine es el de esos boletos; si no, el primero elegido.
  const order = useActiveOrder()
  const complex = useAppStore(state => order ? state.complexById(order.complexId) ?? null : primary)
  const complexId = complex?.id ?? null
  const withTickets = order && order.complexId === complexId ? order : null
  const setOrderQuantity = (key: string, quantity: number) => withTickets && setOrderItems(quantity <= 0
    ? withTickets.items.filter(item => item.key !== key)
    : withTickets.items.map(item => item.key === key ? { ...item, quantity } : item))

  async function add(line: Omit<CartLine, 'key'>) {
    if (!complexId) return
    // Con boletos del mismo cine, todo menos los artículos promocionales va en esa compra.
    if (withTickets && !line.promotional) {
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
      <p className="eyebrow">Dulcería</p>
      <h1 className="page-title">Pide antes de llegar</h1>
      <p className="page-lead">Arma tu pedido y recógelo en el mostrador de tu cine mostrando el código QR de tu compra. También puedes comprar alimentos sin boletos.</p>

      <div className={styles.layout}>
        <section className={styles.main} aria-label="Productos">
          {complex
            ? (
              <>
                <p className={`muted ${styles.where}`}>
                  <MapPin size={16} aria-hidden="true" /> Menú de <strong><ComplexName complex={complex} /></strong>
                </p>
                <FoodCatalog category={category} onCategory={setCategory} complexId={complex.id} onAdd={line => void add(line)}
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
                <FoodCatalog category={category} onCategory={setCategory} complexId={null} browseComplexIds={traditionalIds}
                  onNeedComplex={needComplex} onAdd={line => void add(line)} />
              </>
            )}
        </section>

        <aside className={`card ${styles.order}`} aria-labelledby="tu-pedido">
          <h2 id="tu-pedido"><ShoppingBag size={20} aria-hidden="true" /> Tu pedido</h2>
          {withTickets && (
            <div className={styles.withTickets}>
              <p className={`muted ${styles.small}`}>Con tus boletos de <strong>{withTickets.movieTitle}</strong>. Se entregan con tus boletos.</p>
              {withTickets.items.length > 0
                ? (
                  <div className={styles.scroll}>
                    <EditableOrderLines lines={withTickets.items} complexId={complexId} onQuantity={setOrderQuantity}
                      onReplace={(key, line) => setOrderItems(replaceLine(withTickets.items, key, line))} />
                  </div>
                )
                : <p className={`muted ${styles.small}`}>Agrega alimentos y se sumarán a esa compra.</p>}
              <div className={styles.total}><span>Total estimado con boletos</span><strong>{formatMoney(orderEstimate(withTickets))}</strong></div>
              <Link to={`/compra/${withTickets.screeningId}`} className="btn btn-primary btn-block">Continuar compra</Link>
            </div>
          )}
          {lines.length
            ? (
              <>
                <p className={`muted ${styles.small}`}>Recoges en <strong><ComplexName complex={cartComplex} /></strong></p>
                <div className={styles.scroll}>
                  <EditableOrderLines lines={lines} complexId={cartComplexId} onQuantity={setQuantity} onReplace={(key, line) => cartStore.getState().replace(key, line)} />
                </div>
                <div className={styles.total}><span>Total estimado</span><strong>{formatMoney(estimateCents)}</strong></div>
                <Link to="/dulceria/pago" className="btn btn-primary btn-block">Continuar al pago</Link>
              </>
            )
            : !withTickets && <p className={`muted ${styles.empty}`}>Agrega productos para armar tu pedido.</p>}
        </aside>
      </div>
    </div>
  )
}
