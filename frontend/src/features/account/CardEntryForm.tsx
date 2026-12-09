import { useState, type FormEvent } from 'react'
import { newIdempotencyKey } from '@/shared/lib/ids'
import { cardBrand, type SavedCard } from './memberData'
import styles from './MemberSections.module.css'

interface Props {
  onConfirm: (card: SavedCard) => void
  onCancel: () => void
  saveLocally?: boolean
  disabled?: boolean
}

export default function CardEntryForm({ onConfirm, onCancel, saveLocally = false, disabled = false }: Props) {
  const [alias, setAlias] = useState('')
  const [number, setNumber] = useState('')
  const [expiry, setExpiry] = useState('')
  const [error, setError] = useState('')

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const digits = number.replace(/\D/g, '')
    if (digits.length < 13) { setError('Escribe el número de la tarjeta (13 a 19 dígitos).'); return }
    if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(expiry)) { setError('Escribe un vencimiento válido en formato MM/AA.'); return }
    const brand = cardBrand(digits)
    setNumber('')
    onConfirm({ id: newIdempotencyKey(), alias: alias.trim() || brand, brand, last4: digits.slice(-4), expires: expiry })
  }

  return (
    <form className={styles.form} noValidate onSubmit={submit} autoComplete="off">
      {saveLocally && <label className="field"><span>Alias (opcional)</span><input className="input" value={alias} maxLength={40} disabled={disabled} onChange={event => setAlias(event.target.value)} placeholder="Mi tarjeta" /></label>}
      <label className="field"><span>Número de tarjeta</span><input className="input" value={number} inputMode="numeric" maxLength={23} disabled={disabled} onChange={event => {
        setNumber(event.target.value.replace(/\D/g, '').slice(0, 19).replace(/(\d{4})(?=\d)/g, '$1 '))
        setError('')
      }} /></label>
      <label className="field"><span>Vencimiento (MM/AA)</span><input className="input" value={expiry} inputMode="numeric" maxLength={5} placeholder="MM/AA" disabled={disabled} onChange={event => {
        const digits = event.target.value.replace(/\D/g, '').slice(0, 4)
        setExpiry(digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits)
        setError('')
      }} /></label>
      {error && <p className="field-error" role="alert">{error}</p>}
      {saveLocally && <p className={`muted ${styles.small}`}>Solo guardamos el alias, la marca, los últimos 4 dígitos y el vencimiento en este dispositivo.</p>}
      <div className={styles.actions}>
        <button type="submit" className="btn btn-primary" disabled={disabled}>{saveLocally ? 'Guardar tarjeta' : 'Usar tarjeta'}</button>
        <button type="button" className="btn btn-ghost" disabled={disabled} onClick={onCancel}>Cancelar</button>
      </div>
    </form>
  )
}
