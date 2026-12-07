/** Lista de compras (boletos o pedidos de dulcería) con estado, total y folio; cada una abre su detalle. */
import { Link } from 'react-router'
import type { Purchase } from '@/domain/models'
import { PURCHASE_STATUS_LABELS } from '@/domain/labels'
import { formatDateTime } from '@/shared/lib/datetime'
import { formatMoney } from '@/shared/lib/money'
import styles from './AccountView.module.css'

export default function PurchaseList({ purchases }: { purchases: Purchase[] }) {
  return (
    <ul className={styles.list} role="list">
      {purchases.map(purchase => (
        <li key={purchase.id}>
          <Link to={`/compras/${purchase.id}`} className={`card ${styles.item}`}>
            <span className={styles.title}>{purchase.screening?.movieTitle ?? 'Pedido de dulcería'}</span>
            <span className="muted">{purchase.complex.name} · {formatDateTime(purchase.screening?.startsAt ?? purchase.createdAt)}</span>
            <span className={styles.meta}>
              <span className="badge">{PURCHASE_STATUS_LABELS[purchase.status]}</span>
              <strong>{formatMoney(purchase.totals.totalCents)}</strong>
              {purchase.ticketCode && <span className="muted">Folio {purchase.ticketCode}</span>}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

/**
 * Compra activa: confirmada y con función por venir (hasta 3 horas después de empezar) o, sin boletos,
 * un pedido de dulcería de hoy. Lo demás va en «Pasadas».
 */
export function isActivePurchase(purchase: Purchase, now = Date.now()): boolean {
  if (purchase.status !== 'confirmed' && purchase.status !== 'payment-pending') return false
  if (purchase.screening) return purchase.screening.startsAt.getTime() + 3 * 3_600_000 > now
  return now - purchase.createdAt.getTime() < 24 * 3_600_000
}
