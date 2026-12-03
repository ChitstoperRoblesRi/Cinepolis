/**
 * Encabezado de la compra: cartel, título, clasificación, cine, fecha, hora y sala, y los asientos.
 * Es el mismo en el resumen de la compra, el panel «Tu pedido» de la Dulcería y el carrito, para que la película
 * se vea igual en todas partes. `OrderHeadFromOrder` lo arma con la compra en curso guardada.
 */
import type { ReactNode } from 'react'
import PosterArt from '@/shared/ui/PosterArt'
import RatingBadge from '@/shared/ui/RatingBadge'
import ComplexName from '@/shared/ui/ComplexName'
import { useAppStore } from '@/app/stores/app'
import { formatDate, formatTime } from '@/shared/lib/datetime'
import { hashHue } from '@/shared/lib/text'
import type { Complex, Rating } from '@/domain/models'
import type { ActiveOrder } from './activeOrder'
import styles from './OrderSummary.module.css'

interface Props {
  title: string
  posterUrl?: string | null
  accent?: string
  rating?: Rating | null
  complex: Pick<Complex, 'name' | 'kind'> | null | undefined
  /** Texto si el cine no está en la lista (compras guardadas). */
  complexName?: string
  /** Fecha de negocio (YYYY-MM-DD). */
  businessDate?: string
  startsAt: Date
  timeZone?: string
  room: string
  /** Asientos ya convertidos en etiquetas (F7, F8…). */
  seats?: string[]
  /** Asientos como enlaces para elegirlos de nuevo; sustituye al texto de `seats`. */
  seatLinks?: ReactNode
  /** Contenido extra bajo los asientos (por ejemplo, editar). */
  children?: ReactNode
}

export default function OrderHead({ title, posterUrl, accent, rating, complex, complexName, businessDate, startsAt, timeZone, room, seats, seatLinks, children }: Props) {
  return (
    <>
      <div className={styles.head}>
        <PosterArt className={styles.poster} title={title} accent={accent ?? `hsl(${hashHue(title)} 55% 38%)`} src={posterUrl ?? null} decorative />
        <div>
          <strong className={styles.title}>{title}</strong>
          {rating && <RatingBadge rating={rating} />}
          <p>{complex ? <ComplexName complex={complex} /> : complexName}</p>
          <p>{businessDate ? `${formatDate(businessDate)} · ` : ''}{formatTime(startsAt, timeZone)}</p>
          <p>{room}</p>
        </div>
      </div>
      {seats && (
        <div className={styles.seatsBox}>
          <p className={styles.seats}><span>Asientos</span><strong>{seats.length ? seatLinks ?? seats.join(', ') : 'Sin elegir'}</strong></p>
          {children}
        </div>
      )}
    </>
  )
}

/** El encabezado con los datos de la compra en curso guardada (carrito y Dulcería). */
export function OrderHeadFromOrder({ order, seatLinks, children }: { order: ActiveOrder; seatLinks?: ReactNode; children?: ReactNode }) {
  const complex = useAppStore(state => state.complexById(order.complexId))
  return (
    <div className={styles.box}>
      <OrderHead title={order.movieTitle} posterUrl={order.posterUrl} accent={order.accent} rating={order.rating ?? null}
        complex={complex} complexName={order.complexName} businessDate={order.businessDate} startsAt={new Date(order.startsAt)}
        timeZone={complex?.timeZone} room={order.room} seats={order.seats.map(seat => seat.label)} seatLinks={seatLinks}>
        {children}
      </OrderHead>
    </div>
  )
}
