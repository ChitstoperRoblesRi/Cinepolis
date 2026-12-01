/** Productos elegidos con su cantidad. Lo usan el carrito, la pestaña Dulcería y la compra de boletos. */
import { Pencil, Trash2 } from 'lucide-react'
import QuantityStepper from '@/shared/ui/QuantityStepper'
import { formatMoney } from '@/shared/lib/money'
import type { CartLine } from '@/app/stores/cart'
import styles from './OrderLines.module.css'

interface Props {
  lines: CartLine[]
  onQuantity: (key: string, quantity: number) => void
  /** Si se da, las líneas que se pueden personalizar muestran «Editar». */
  onEdit?: (line: CartLine) => void
  canEdit?: (line: CartLine) => boolean
}

export default function OrderLines({ lines, onQuantity, onEdit, canEdit = () => true }: Props) {
  return (
    <ul className={styles.lines} role="list">
      {lines.map(line => (
        <li key={line.key}>
          <div className={styles.info}>
            <strong>{line.name}</strong>
            {/* Cada parte del producto (tamaño, sabores, bebida del combo…) en su viñeta, como en el carrito oficial. */}
            {line.detail && (
              <ul className={styles.parts}>
                {line.detail.split(' · ').map((part, index) => <li key={`${index}-${part}`}>{part}</li>)}
              </ul>
            )}
            <span>{formatMoney(line.estimateCents * line.quantity)}</span>
          </div>
          <div className={styles.controls}>
            <QuantityStepper value={line.quantity} label={line.name} min={1} max={10} onChange={value => onQuantity(line.key, value)} />
            <span className={styles.buttons}>
              {onEdit && canEdit(line) && (
                <button type="button" className={styles.edit} aria-label={`Editar ${line.name}`} onClick={() => onEdit(line)}><Pencil size={16} /> Editar</button>
              )}
              <button type="button" className={styles.remove} aria-label={`Quitar ${line.name}`} onClick={() => onQuantity(line.key, 0)}><Trash2 size={18} /></button>
            </span>
          </div>
        </li>
      ))}
    </ul>
  )
}
