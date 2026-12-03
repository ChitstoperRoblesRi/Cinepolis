/**
 * «Tu pedido»: el mismo contenido en el carrito lateral y en la Dulcería. Muestra la compra de boletos en curso
 * (película, asientos con tipo y precio, alimentos y total) y el pedido de dulcería sin boletos. Desde aquí se edita todo:
 * cine u horario, asientos (tocar un asiento lleva a elegirlo de nuevo), alimentos y cantidades.
 * Al quitar todos los boletos, los alimentos se quedan en el carrito, como en cinepolis.com.
 */
import { useState, type ReactNode } from 'react'
import { Armchair, Pencil, ShoppingCart, Trash2 } from 'lucide-react'
import ComplexName from '@/shared/ui/ComplexName'
import EditableOrderLines from '@/features/food/EditableOrderLines'
import { orderEstimate, setOrderItems, setOrderSeats, useActiveOrder, type ActiveOrder } from './activeOrder'
import { OrderHeadFromOrder } from './OrderHead'
import { cartStore, replaceLine, useCartStore, type CartLine } from '@/app/stores/cart'
import { appStore, useAppStore } from '@/app/stores/app'
import { useServices } from '@/app/services'
import { confirmAction, toast } from '@/shared/feedback'
import { formatMoney } from '@/shared/lib/money'
import { errorMessage } from '@/shared/lib/messages'
import { toApiError } from '@/shared/lib/errors'
import styles from './OrderPanel.module.css'

export interface SeatRow {
  id: string
  label: string
  typeName: string
  priceCents: number
}

/** Boletos con su tipo y precio, «Editar» (vuelve a elegir asientos) y quitar. Igual en el carrito, la Dulcería y la compra. */
export function SeatRows({ seats, onEdit, onRemove, busy = false }: { seats: SeatRow[]; onEdit?: () => void; onRemove?: (id: string) => void; busy?: boolean }) {
  return (
    <ul className={styles.seats} role="list">
      {seats.map(seat => (
        <li key={seat.id}>
          <Armchair size={18} aria-hidden="true" />
          <span className={styles.seatInfo}>
            <strong>{seat.typeName}</strong>
            <small>Asiento {seat.label}</small>
          </span>
          <span className={styles.price}>{formatMoney(seat.priceCents)}</span>
          <span className={styles.seatActions}>
            {onEdit
              ? <button type="button" className={styles.link} onClick={onEdit} aria-label={`Editar asiento ${seat.label}`}><Pencil size={14} /> Editar</button>
              : <span />}
            {onRemove && (
              <button type="button" className={styles.remove} disabled={busy} aria-label={`Quitar asiento ${seat.label}`} onClick={() => onRemove(seat.id)}><Trash2 size={16} /></button>
            )}
          </span>
        </li>
      ))}
    </ul>
  )
}

/** Etiquetas de asientos que llevan a elegirlos de nuevo (en el encabezado de la película). */
export function SeatLinks({ labels, onEdit }: { labels: string[]; onEdit: () => void }) {
  return (
    <>
      {labels.map((label, index) => (
        <span key={label}>
          {index > 0 && ', '}
          <button type="button" className={styles.seatLink} onClick={onEdit} title="Cambiar asientos">{label}</button>
        </span>
      ))}
    </>
  )
}

interface Props {
  /** Navega a otra página (el carrito además se cierra). */
  go: (path: string) => void
  /** Cierra el contenedor antes de abrir el selector de cines (el carrito lateral). */
  onClose?: () => void
  /** Lo que se muestra sin nada en el pedido. */
  empty: ReactNode
}

export default function OrderPanel({ go, onClose, empty }: Props) {
  const { lines, complexId, needsTicketCode, estimateCents, setQuantity } = useCartStore(state => state)
  const complex = useAppStore(state => complexId ? state.complexById(complexId) : undefined)
  const order = useActiveOrder()
  if (!lines.length && !order) return <>{empty}</>
  return (
    <div className={styles.sections}>
      {order && <TicketOrder order={order} go={go} onClose={onClose} />}
      {lines.length > 0 && (
        <section className={styles.section} aria-labelledby="pedido-dulceria">
          <h3 id="pedido-dulceria">Dulcería</h3>
          <p className={styles.where}>Recoges en <strong><ComplexName complex={complex} /></strong></p>
          <EditableOrderLines lines={lines} complexId={complexId} onQuantity={setQuantity} onReplace={(key, line) => cartStore.getState().replace(key, line)} />
          {needsTicketCode && <p className={`notice ${styles.notice}`}>Para recoger alimentos necesitarás el folio de tus boletos de este complejo.</p>}
          <div className={styles.total}><span>Total estimado</span><strong>{formatMoney(estimateCents)}</strong></div>
          <p className={`muted ${styles.small}`}>El importe final se confirma antes de pagar.</p>
          <button type="button" className="btn btn-primary btn-block" onClick={() => go('/dulceria/pago')}>Pagar dulcería</button>
        </section>
      )}
    </div>
  )
}

/** Vacío del carrito lateral: accesos a la cartelera y la dulcería. */
export function EmptyCart({ go }: { go: (path: string) => void }) {
  return (
    <div className={styles.empty}>
      <ShoppingCart size={40} aria-hidden="true" />
      <p>Tu carrito está vacío.</p>
      <div className={styles.emptyActions}>
        <button type="button" className="btn btn-primary" onClick={() => go('/cartelera')}>Ver cartelera</button>
        <button type="button" className="btn btn-secondary" onClick={() => go('/dulceria')}>Ver dulcería</button>
      </div>
    </div>
  )
}

function TicketOrder({ order, go, onClose }: { order: ActiveOrder; go: (path: string) => void; onClose?: () => void }) {
  const { checkout } = useServices()
  const [busy, setBusy] = useState(false)
  const editSeats = () => go(`/compra/${order.screeningId}?paso=asientos`)
  const setItemQuantity = (key: string, quantity: number) => setOrderItems(quantity <= 0
    ? order.items.filter(item => item.key !== key)
    : order.items.map(item => item.key === key ? { ...item, quantity } : item))

  /** Quita un asiento del apartado; con el último se liberan los boletos y los alimentos pasan al carrito. */
  async function removeSeat(seatId: string) {
    const remaining = order.seats.map(seat => seat.id).filter(id => id !== seatId)
    if (!remaining.length) return removeAll()
    setBusy(true)
    try {
      const hold = await checkout.updateHold(order.holdId, remaining)
      setOrderSeats(hold.seatIds, hold.expiresAt.toISOString())
    } catch (error) {
      toast(errorMessage(toApiError(error)), 'error')
    } finally {
      setBusy(false)
    }
  }

  async function removeAll() {
    const ok = await confirmAction({
      title: 'Quitar boletos',
      text: `Se liberan tus asientos para ${order.movieTitle}.${order.items.length ? ' Tus alimentos se quedan en el carrito.' : ''}`,
      cancelLabel: 'Conservar',
      confirmLabel: 'Quitar boletos',
      danger: true
    })
    if (!ok) return
    setBusy(true)
    await checkout.releaseHold(order.holdId).catch(() => undefined)
    setOrderSeats([], order.expiresAt)
    setBusy(false)
  }

  /** Cambiar de cine o de horario: se elige en la ficha de la película; al elegir otra función se reemplaza esta. */
  function changeFunction() {
    onClose?.()
    appStore.getState().askForComplexes(`/peliculas/${order.movieSlug}`)
  }

  return (
    <TicketOrderView title={order.movieTitle} busy={busy}
      head={(
        <OrderHeadFromOrder order={order} seatLinks={<SeatLinks labels={order.seats.map(seat => seat.label)} onEdit={editSeats} />}>
          <button type="button" className={styles.link} onClick={changeFunction}><Pencil size={14} /> Cambiar cine u horario</button>
        </OrderHeadFromOrder>
      )}
      seats={order.seats} onEditSeats={editSeats} onRemoveSeat={id => void removeSeat(id)}
      items={order.items} complexId={order.complexId} onItemQuantity={setItemQuantity}
      onItemReplace={(key, line) => setOrderItems(replaceLine(order.items, key, line))}
      onAddFood={() => go(`/dulceria?complejo=${order.complexId}`)}
      totals={(
        <>
          <div className={styles.total}><span>Total estimado</span><strong>{formatMoney(orderEstimate(order))}</strong></div>
          <p className={`muted ${styles.small}`}>Incluye el cargo por servicio. Las promociones y el total final se confirman antes de pagar.</p>
        </>
      )}
      actions={(
        <>
          <button type="button" className="btn btn-primary btn-block" onClick={() => go(`/compra/${order.screeningId}`)}>Continuar compra</button>
          <button type="button" className="btn btn-ghost btn-block" disabled={busy} onClick={() => void removeAll()}>Quitar boletos</button>
        </>
      )} />
  )
}

interface TicketOrderViewProps {
  title: string
  /** Película y asientos (`OrderHead`). */
  head: ReactNode
  seats: SeatRow[]
  onEditSeats?: () => void
  onRemoveSeat?: (seatId: string) => void
  items: CartLine[]
  complexId: string | null
  onItemQuantity: (key: string, quantity: number) => void
  onItemReplace: (key: string, line: Omit<CartLine, 'key'>) => void
  /** «Añadir más alimentos». */
  onAddFood?: () => void
  totals: ReactNode
  actions: ReactNode
  busy?: boolean
}

/**
 * La compra de boletos como se ve en todas partes: carrito, Dulcería y proceso de compra. Solo cambian el total
 * (estimado o el del servidor) y los botones; película, boletos y alimentos son idénticos.
 */
export function TicketOrderView({ title, head, seats, onEditSeats, onRemoveSeat, items, complexId, onItemQuantity, onItemReplace, onAddFood, totals, actions, busy = false }: TicketOrderViewProps) {
  return (
    <section className={styles.section} aria-labelledby="pedido-boletos" aria-busy={busy}>
      <h3 id="pedido-boletos" className="visually-hidden">Compra de boletos: {title}</h3>
      {head}
      <h4 className={styles.subhead}>Boletos ({seats.length})</h4>
      {seats.length
        ? <SeatRows seats={seats} onEdit={onEditSeats} onRemove={onRemoveSeat} busy={busy} />
        : <p className={`muted ${styles.small}`}>Elige tus asientos en el mapa.</p>}
      <h4 className={styles.subhead}>Alimentos ({items.reduce((sum, item) => sum + item.quantity, 0)})</h4>
      {items.length > 0 && <EditableOrderLines lines={items} complexId={complexId} onQuantity={onItemQuantity} onReplace={onItemReplace} />}
      {onAddFood && <button type="button" className={styles.addMore} onClick={onAddFood}>Añadir más alimentos</button>}
      {totals}
      <div className={styles.actions}>{actions}</div>
    </section>
  )
}
