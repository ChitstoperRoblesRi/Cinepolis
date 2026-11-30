/** Código promocional de alimentos: se escribe, se aplica y el servidor dice si descuenta. */
import { useId, useState, type FormEvent } from 'react'
import { TicketPercent, X } from 'lucide-react'
import type { Quote } from '@/domain/models'
import { formatMoney } from '@/shared/lib/money'
import styles from './PromoCodeField.module.css'

interface Props {
  /** Código aplicado en la compra, o `null`. */
  code: string | null
  /** Lo que respondió la cotización sobre ese código. */
  result: Quote['promoCode']
  onApply: (code: string) => void
  onRemove: () => void
}

export default function PromoCodeField({ code, result, onApply, onRemove }: Props) {
  const id = useId()
  const [draft, setDraft] = useState('')

  function submit(event: FormEvent) {
    event.preventDefault()
    const value = draft.trim().toUpperCase()
    if (!value) return
    onApply(value)
    setDraft('')
  }

  if (code) {
    const pending = !result || result.code !== code
    return (
      <div className={styles.field}>
        <p className={styles.label}>Código promocional de alimentos</p>
        <div className={styles.applied}>
          <TicketPercent size={18} aria-hidden="true" />
          <strong>{code}</strong>
          <button type="button" className={styles.remove} aria-label={`Quitar el código ${code}`} onClick={onRemove}><X size={16} /></button>
        </div>
        <p role="status" className={pending ? 'muted' : result.applied ? 'notice notice-success' : 'notice notice-warning'}>
          {pending ? 'Revisando el código…' : result.applied ? `Descuento de ${formatMoney(result.discountCents)} en alimentos.` : result.reason}
        </p>
      </div>
    )
  }

  return (
    <form className={styles.field} onSubmit={submit}>
      <label className={styles.label} htmlFor={id}>Código promocional de alimentos</label>
      <div className={styles.row}>
        <input id={id} className="input" value={draft} autoComplete="off" spellCheck={false} placeholder="Escribe tu código"
          onChange={event => setDraft(event.target.value)} />
        <button type="submit" className="btn btn-secondary" disabled={!draft.trim()}>Aplicar</button>
      </div>
    </form>
  )
}
