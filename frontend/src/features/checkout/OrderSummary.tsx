import type { ReactNode } from 'react'
import type { Movie, Quote, Screening, SeatLayout } from '@/domain/models'
import PosterArt from '@/shared/ui/PosterArt'
import { formatDate, formatTime } from '@/shared/lib/datetime'
import { formatMoney } from '@/shared/lib/money'
import { useAppStore } from '@/app/stores/app'
import ComplexName from '@/shared/ui/ComplexName'
import RatingBadge from '@/shared/ui/RatingBadge'
import styles from './OrderSummary.module.css'

interface Props {
  movie: Movie | undefined
  screening: Screening
  layout: SeatLayout | undefined
  seatIds: string[]
  quote: Quote | null
  quoting: boolean
  /**
   * Alimentos editables (cantidad, editar, quitar), los mismos de la Dulcería. Si se da, sustituye
   * a las líneas de productos de la cotización.
   */
  foodEditor?: ReactNode
  children?: ReactNode
}

export default function OrderSummary({ movie, screening, layout, seatIds, quote, quoting, foodEditor, children }: Props) {
  const complex = useAppStore(state => state.complexById(screening.complexId))
  const map = new Map(layout?.rows.flatMap(row => row.cells.flatMap(cell => cell ? [[cell.id, cell.label] as const] : [])) ?? [])
  const labels = seatIds.map(id => map.get(id) ?? id)
  // El descuento total junta la promoción de boletos y el código de alimentos; se muestran por separado.
  const codeDiscount = quote?.promoCode?.applied ? quote.promoCode.discountCents : 0
  const ticketDiscount = (quote?.discountCents ?? 0) - codeDiscount

  return (
    <aside className={styles.summary} aria-label="Resumen de tu compra">
      <div className={styles.head}>
        {movie && <PosterArt className={styles.poster} title={movie.title} accent={movie.accent} src={movie.posterUrl} decorative />}
        <div>
          <strong className={styles.title}>{movie?.title ?? 'Función'}</strong>
          {movie && <RatingBadge rating={movie.rating} />}
          <p><ComplexName complex={complex} /></p>
          <p>{formatDate(screening.businessDate)} · {formatTime(screening.startsAt, complex?.timeZone)}</p>
          <p>{screening.room.label} · {screening.room.type.name} · {screening.projection.name} · {screening.language.name}</p>
        </div>
      </div>
      <div className={styles.body}>
        <p className={styles.seats}><span>Asientos</span><strong>{labels.length ? labels.join(', ') : 'Sin elegir'}</strong></p>
        {quote
          ? (
            <>
              <ul className={styles.lines} role="list" aria-busy={quoting}>
                {quote.lines.filter(line => !foodEditor || line.kind !== 'product').map((line, index) => (
                  <li key={index}>
                    <span>{line.quantity} × {line.description}{line.detail && <small>{line.detail}</small>}</span>
                    <span>{formatMoney(line.totalCents)}</span>
                  </li>
                ))}
                {ticketDiscount > 0 && <li className={styles.discount}><span>{quote.promotion?.title}</span><span>−{formatMoney(ticketDiscount)}</span></li>}
                {codeDiscount > 0 && <li className={styles.discount}><span>{quote.promoCode?.title}</span><span>−{formatMoney(codeDiscount)}</span></li>}
                {quote.serviceFeeCents > 0 && <li><span>Cargo por servicio en línea</span><span>{formatMoney(quote.serviceFeeCents)}</span></li>}
              </ul>
              {foodEditor && <div className={styles.food}><p className={styles.foodTitle}>Alimentos</p><div className={styles.foodList}>{foodEditor}</div></div>}
              <p className={styles.total}><span>Total</span><strong>{formatMoney(quote.totalCents)}</strong></p>
              {quote.promotion && !quote.promotion.applied && <p className="notice notice-warning">{quote.promotion.title}: {quote.promotion.reason}</p>}
            </>
          )
          : seatIds.length > 0 && <p className="muted">El total se calcula al confirmar tus asientos.</p>}
        {quoting && <p className={`muted ${styles.small}`} role="status">Actualizando total…</p>}
      </div>
      <div className={styles.actions}>{children}</div>
    </aside>
  )
}
