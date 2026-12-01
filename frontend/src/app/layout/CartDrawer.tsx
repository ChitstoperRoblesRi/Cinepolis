/**
 * Carrito lateral. Muestra la compra de boletos en curso (asientos apartados, tipos, alimentos y tiempo)
 * y el pedido de dulcería sin boletos. Desde aquí se edita todo: cine u horario, asientos, alimentos y cantidades.
 */
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Armchair, MapPin, Pencil, ShoppingCart, Trash2 } from 'lucide-react'
import BaseDialog from '@/shared/ui/BaseDialog'
import ComplexName from '@/shared/ui/ComplexName'
import CountdownTimer from '@/shared/ui/CountdownTimer'
import EditableOrderLines from '@/features/food/EditableOrderLines'
import {
  clearActiveOrder, orderEstimate, setOrderItems, setOrderSeats, useActiveOrder, type ActiveOrder
} from '@/features/checkout/activeOrder'
import { forgetCheckout } from '@/features/checkout/useCheckout'
import { cartStore, replaceLine, useCartStore } from '@/app/stores/cart'
import { appStore, useAppStore } from '@/app/stores/app'
import { useServices } from '@/app/services'
import { confirmAction, toast } from '@/shared/feedback'
import { formatDateTime } from '@/shared/lib/datetime'
import { formatMoney } from '@/shared/lib/money'
import { errorMessage } from '@/shared/lib/messages'
import { toApiError } from '@/shared/lib/errors'
import styles from './CartDrawer.module.css'

export default function CartDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { lines, complexId, needsTicketCode, estimateCents, setQuantity } = useCartStore(state => state)
  const complex = useAppStore(state => complexId ? state.complexById(complexId) : undefined)
  const order = useActiveOrder()
  const navigate = useNavigate()
  const empty = !lines.length && !order

  function go(path: string) {
    onClose()
    void navigate(path)
  }

  return (
    <BaseDialog open={open} label="Carrito" side="right" onClose={onClose} header={<h2>Tu carrito</h2>}>
      {empty
        ? (
          <div className={styles.empty}>
            <ShoppingCart size={40} aria-hidden="true" />
            <p>Tu carrito está vacío.</p>
            <div className={styles.emptyActions}>
              <Link to="/cartelera" className="btn btn-primary" onClick={onClose}>Ver cartelera</Link>
              <Link to="/dulceria" className="btn btn-secondary" onClick={onClose}>Ver dulcería</Link>
            </div>
          </div>
        )
        : (
          <div className={styles.sections}>
            {order && <TicketOrder order={order} go={go} onClose={onClose} />}
            {lines.length > 0 && (
              <section className={styles.section} aria-labelledby="carrito-dulceria">
                <h3 id="carrito-dulceria">Dulcería</h3>
                <p className={styles.where}>Recoges en <strong><ComplexName complex={complex} /></strong></p>
                <EditableOrderLines lines={lines} complexId={complexId} onQuantity={setQuantity} onReplace={(key, line) => cartStore.getState().replace(key, line)} />
                {needsTicketCode && <p className={`notice ${styles.notice}`}>Para recoger alimentos necesitarás el folio de tus boletos de este complejo.</p>}
                <div className={styles.total}><span>Total estimado</span><strong>{formatMoney(estimateCents)}</strong></div>
                <p className={`muted ${styles.small}`}>El importe final se confirma antes de pagar.</p>
                <button type="button" className="btn btn-primary btn-block" onClick={() => go('/dulceria/pago')}>Pagar dulcería</button>
              </section>
            )}
          </div>
        )}
    </BaseDialog>
  )
}

function TicketOrder({ order, go, onClose }: { order: ActiveOrder; go: (path: string) => void; onClose: () => void }) {
  const { checkout } = useServices()
  const orderComplex = useAppStore(state => state.complexById(order.complexId))
  const timeZone = orderComplex?.timeZone
  const [busy, setBusy] = useState(false)
  const setItemQuantity = (key: string, quantity: number) => setOrderItems(quantity <= 0
    ? order.items.filter(item => item.key !== key)
    : order.items.map(item => item.key === key ? { ...item, quantity } : item))

  /** Quita un asiento del apartado; con el último se libera la compra completa. */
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
      text: `Se liberan tus asientos para ${order.movieTitle}${order.items.length ? ' y se quitan los alimentos de esa compra' : ''}.`,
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
    onClose()
    appStore.getState().askForComplexes(`/peliculas/${order.movieSlug}`)
  }

  function expired() {
    forgetCheckout(order.screeningId)
    clearActiveOrder(order.screeningId)
    toast('Venció el tiempo de tus boletos. Los asientos se liberaron.', 'error')
  }

  return (
    <section className={styles.section} aria-labelledby="carrito-boletos" aria-busy={busy}>
      <div className={styles.orderHead}>
        <h3 id="carrito-boletos">{order.movieTitle}</h3>
        <CountdownTimer until={new Date(order.expiresAt)} onExpired={expired} tone="light" />
      </div>
      <div className={styles.function}>
        <p><MapPin size={15} aria-hidden="true" /> <strong>{orderComplex ? <ComplexName complex={orderComplex} /> : order.complexName}</strong></p>
        <p className="muted">{formatDateTime(new Date(order.startsAt), timeZone)} · {order.room}</p>
        <button type="button" className={styles.link} onClick={changeFunction}><Pencil size={14} /> Cambiar cine u horario</button>
      </div>

      <h4 className={styles.subhead}>Boletos ({order.seats.length})</h4>
      <ul className={styles.seats} role="list">
        {order.seats.map(seat => (
          <li key={seat.id}>
            <Armchair size={18} aria-hidden="true" />
            <span className={styles.seatInfo}>
              <strong>{seat.typeName}</strong>
              <small>Asiento {seat.label}</small>
            </span>
            <span className={styles.price}>{formatMoney(seat.priceCents)}</span>
            <span className={styles.seatActions}>
              <button type="button" className={styles.link} onClick={() => go(`/compra/${order.screeningId}?paso=asientos`)} aria-label={`Editar asiento ${seat.label}`}>
                <Pencil size={14} /> Editar
              </button>
              <button type="button" className={styles.remove} disabled={busy} aria-label={`Quitar asiento ${seat.label}`} onClick={() => void removeSeat(seat.id)}><Trash2 size={16} /></button>
            </span>
          </li>
        ))}
      </ul>

      <h4 className={styles.subhead}>Alimentos ({order.items.reduce((sum, item) => sum + item.quantity, 0)})</h4>
      {order.items.length > 0 && (
        <EditableOrderLines lines={order.items} complexId={order.complexId} onQuantity={setItemQuantity}
          onReplace={(key, line) => setOrderItems(replaceLine(order.items, key, line))} />
      )}
      <button type="button" className={styles.addMore} onClick={() => go(`/dulceria?complejo=${order.complexId}`)}>Añadir más alimentos</button>

      <div className={styles.total}><span>Total estimado</span><strong>{formatMoney(orderEstimate(order))}</strong></div>
      <p className={`muted ${styles.small}`}>Incluye el cargo por servicio. Las promociones y el total final se confirman antes de pagar.</p>
      <button type="button" className="btn btn-primary btn-block" onClick={() => go(`/compra/${order.screeningId}`)}>Continuar compra</button>
      <button type="button" className="btn btn-ghost btn-block" disabled={busy} onClick={() => void removeAll()}>Quitar boletos</button>
    </section>
  )
}
