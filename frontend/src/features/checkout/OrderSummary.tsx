/**
 * «Tu pedido» en el proceso de compra: la misma vista del carrito y la Dulcería (`TicketOrderView`), con el total que
 * calcula el servidor (promoción, código y cargo por servicio) y los botones del paso. El panel se desplaza por dentro
 * y los botones quedan siempre a la vista.
 */
import type { ReactNode } from 'react'
import { ShoppingBag } from 'lucide-react'
import type { Movie, Quote, Screening, SeatLayout } from '@/domain/models'
import type { CartLine } from '@/app/stores/cart'
import { formatMoney } from '@/shared/lib/money'
import { useAppStore } from '@/app/stores/app'
import OrderHead from './OrderHead'
import { SeatLinks, TicketOrderView, type SeatRow } from './OrderPanel'
import styles from './OrderSummary.module.css'

interface Props {
  movie: Movie | undefined
  screening: Screening
  layout: SeatLayout | undefined
  seatIds: string[]
  quote: Quote | null
  quoting: boolean
  /** Boletos con tipo y precio, como en el carrito y la Dulcería. */
  seatRows: SeatRow[]
  /** Vuelve a la selección de asientos (al tocar un asiento o «Editar»); sin él, se editan en el mapa. */
  onEditSeats?: () => void
  onRemoveSeat?: (seatId: string) => void
  items: CartLine[]
  onItemQuantity: (key: string, quantity: number) => void
  onItemReplace: (key: string, line: Omit<CartLine, 'key'>) => void
  /** Lleva al paso de alimentos. */
  onAddFood?: () => void
  /** Función de otro día: sin apartado de alimentos. */
  noFood?: boolean
  children?: ReactNode
}

export default function OrderSummary({ movie, screening, layout, seatIds, quote, quoting, seatRows, onEditSeats, onRemoveSeat, items, onItemQuantity, onItemReplace, onAddFood, noFood = false, children }: Props) {
  const complex = useAppStore(state => state.complexById(screening.complexId))
  const map = new Map(layout?.rows.flatMap(row => row.cells.flatMap(cell => cell ? [[cell.id, cell.label] as const] : [])) ?? [])
  const labels = seatIds.map(id => map.get(id) ?? id)
  // El descuento total junta la promoción de boletos y el código de alimentos; se muestran por separado.
  const codeDiscount = quote?.promoCode?.applied ? quote.promoCode.discountCents : 0
  const ticketDiscount = (quote?.discountCents ?? 0) - codeDiscount
  // Antes de cotizar (paso de asientos) se muestra el mismo total estimado del carrito.
  const estimate = seatRows.reduce((sum, seat) => sum + seat.priceCents, 0) + items.reduce((sum, line) => sum + line.estimateCents * line.quantity, 0)

  return (
    <aside className={styles.summary} aria-labelledby="tu-pedido-compra">
      <h2 id="tu-pedido-compra" className={styles.heading}><ShoppingBag size={20} aria-hidden="true" /> Tu pedido</h2>
      <TicketOrderView title={movie?.title ?? 'Función'}
        head={(
          <div className={styles.box}>
            <OrderHead title={movie?.title ?? 'Función'} posterUrl={movie?.posterUrl} accent={movie?.accent} rating={movie?.rating}
              complex={complex} businessDate={screening.businessDate} startsAt={screening.startsAt} timeZone={complex?.timeZone}
              room={`${screening.room.label} · ${screening.room.type.name} · ${screening.projection.name} · ${screening.language.name}`}
              seats={labels} seatLinks={onEditSeats && labels.length ? <SeatLinks labels={labels} onEdit={onEditSeats} /> : undefined} />
          </div>
        )}
        seats={seatRows} onEditSeats={onEditSeats} onRemoveSeat={onRemoveSeat}
        items={items} complexId={screening.complexId} onItemQuantity={onItemQuantity} onItemReplace={onItemReplace} onAddFood={onAddFood} noFood={noFood}
        totals={quote
          ? (
            <div className={styles.totals} aria-busy={quoting}>
              <ul className={styles.lines} role="list">
                {ticketDiscount > 0 && <li className={styles.discount}><span>{quote.promotion?.title}</span><span>−{formatMoney(ticketDiscount)}</span></li>}
                {codeDiscount > 0 && <li className={styles.discount}><span>{quote.promoCode?.title}</span><span>−{formatMoney(codeDiscount)}</span></li>}
                {quote.extraFeeCents > 0 && <li><span>{quote.extraFeeLabel ?? 'Cargo adicional'}</span><span>{formatMoney(quote.extraFeeCents)}</span></li>}
                {quote.serviceFeeCents > 0 && <li><span>Cargo por servicio en línea</span><span>{formatMoney(quote.serviceFeeCents)}</span></li>}
              </ul>
              <p className={styles.total}><span>Total</span><strong>{formatMoney(quote.totalCents)}</strong></p>
              {quote.promotion && !quote.promotion.applied && <p className="notice notice-warning">{quote.promotion.title}: {quote.promotion.reason}</p>}
              {quoting && <p className={`muted ${styles.small}`} role="status">Actualizando total…</p>}
            </div>
          )
          : seatRows.length > 0 && (
            <div className={styles.totals}>
              <p className={styles.total}><span>Total estimado</span><strong>{formatMoney(estimate)}</strong></p>
              <p className={`muted ${styles.small}`}>Sin cargo por servicio. El total se confirma al continuar.</p>
            </div>
          )}
        actions={children} />
    </aside>
  )
}
