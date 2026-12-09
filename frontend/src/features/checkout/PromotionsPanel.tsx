/**
 * «Agregar folios y promociones», arriba de los boletos y del pago, como en cinepolis.com: aviso para iniciar sesión en
 * el Club, folios (Cinepass y promocionales), tarjeta Mastercard y la lista de promociones con su contador.
 * El servidor decide qué aplica (`quote.promotions`); aquí solo se elige y se muestra el motivo de las bloqueadas.
 */
import { useId, useState, type FormEvent } from 'react'
import { ChevronRight, CircleCheck, CircleX, CreditCard, Minus, Plus, TicketPercent, TriangleAlert, X } from 'lucide-react'
import type { PromotionPick, Quote, QuotePromotion } from '@/domain/models'
import { useServices } from '@/app/services'
import { openAccount } from '@/features/account/accountPrompt'
import { toApiError } from '@/shared/lib/errors'
import { errorMessage } from '@/shared/lib/messages'
import { formatMoney } from '@/shared/lib/money'
import { cx } from '@/shared/lib/cx'
import styles from './PromotionsPanel.module.css'

type Tab = 'folio' | 'cinepass' | 'mastercard'
const TABS: { id: Tab; label: string }[] = [
  { id: 'folio', label: 'Folios' },
  { id: 'cinepass', label: 'Cinepass' },
  { id: 'mastercard', label: 'Mastercard 2x1' }
]
/** Tarjeta de prueba publicada por Mastercard: el sitio es una simulación. */
export const TEST_CARD = '5555 5555 5555 4444'

export interface PromotionCard {
  token: string
  last4: string
}

interface Props {
  quote: Quote | null
  /** Boletos (con asientos) o pedido solo de dulcería. */
  mode: 'tickets' | 'food'
  signedIn: boolean
  picks: PromotionPick[]
  onPicks: (picks: PromotionPick[]) => void
  codes: string[]
  onCodes: (codes: string[]) => void
  card: PromotionCard | null
  onCard: (card: PromotionCard | null) => void
  seatLabel?: (seatId: string) => string
  /** Asientos de la compra (en boletos): sin esperar al servidor, ningún «+» pide más asientos de los que hay. */
  seatCount?: number
}

/** 16 dígitos en grupos de cuatro, como se ven en la tarjeta. */
export function formatCardNumber(value: string): string {
  return value.replace(/\D/g, '').slice(0, 16).replace(/(\d{4})(?=\d)/g, '$1 ')
}

/** Usos que quedan por elegir en esta compra: los disponibles menos los ya elegidos (aunque el servidor no responda aún). */
export function remainingUses(item: QuotePromotion, chosen: number): number | null {
  return item.available === null ? null : Math.max(0, item.available - chosen)
}

/**
 * Por qué no se puede agregar otro uso, o null si se puede. Usa lo elegido en este momento (`picks`), no lo que ya
 * aplicó la última cotización: así varios clics seguidos no pasan del tope mientras el servidor responde.
 */
export function addBlockReason(item: QuotePromotion, picks: PromotionPick[], promotions: QuotePromotion[], mode: Props['mode'],
  seatCount?: number): string | null {
  if (item.status === 'blocked') return item.reason ?? 'Esta promoción no aplica a tu compra.'
  const chosen = picks.find(pick => pick.id === item.id)?.quantity ?? 0
  if (item.available !== null && chosen >= item.available)
    return `Puedes elegir esta promoción hasta ${item.available} ${item.available === 1 ? 'vez' : 'veces'} en esta compra.`
  // Asientos: los que ya toman todas las promociones elegidas más los de un uso más no pueden pasar de los de la compra.
  if (mode === 'tickets' && seatCount !== undefined && item.seatsPerUse > 0 && item.appliesTo !== 'food') {
    const used = picks.reduce((sum, pick) => {
      const promotion = promotions.find(other => other.id === pick.id)
      return sum + (promotion && promotion.appliesTo !== 'food' ? pick.quantity * promotion.seatsPerUse : 0)
    }, 0)
    if (used + item.seatsPerUse > seatCount)
      return `Para poder usar esta promoción debes seleccionar por lo menos ${used + item.seatsPerUse} asientos.`
  }
  // El total que calculó el servidor (cupo, folio, piezas de dulcería…), comparado con lo elegido ahora.
  if (chosen >= item.max) return 'No puedes usarla más veces en esta compra.'
  return null
}

export default function PromotionsPanel({ quote, mode, signedIn, picks, onPicks, codes, onCodes, card, onCard, seatLabel, seatCount }: Props) {
  const { checkout } = useServices()
  const uid = useId()
  const [tab, setTab] = useState<Tab>('folio')
  const [draft, setDraft] = useState('')
  const [cardError, setCardError] = useState<string | null>(null)
  const [validating, setValidating] = useState(false)
  // Motivo visible de una promoción que no se puede agregar (al tocar «+»).
  const [shown, setShown] = useState<Record<string, string>>({})

  const promotions = quote?.promotions ?? []
  const quantityOf = (id: string) => picks.find(pick => pick.id === id)?.quantity ?? 0

  function change(item: QuotePromotion, delta: 1 | -1) {
    const current = quantityOf(item.id)
    if (delta > 0) {
      const reason = addBlockReason(item, picks, promotions, mode, seatCount)
      if (reason) {
        setShown(previous => ({ ...previous, [item.id]: reason }))
        return
      }
    }
    setShown(previous => Object.fromEntries(Object.entries(previous).filter(([id]) => id !== item.id)))
    const next = current + delta
    onPicks(next <= 0
      ? picks.filter(pick => pick.id !== item.id)
      : current === 0 ? [...picks, { id: item.id, quantity: next }] : picks.map(pick => pick.id === item.id ? { ...pick, quantity: next } : pick))
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (tab === 'mastercard') {
      const digits = draft.replace(/\D/g, '')
      if (digits.length !== 16) {
        setCardError('Escribe los 16 dígitos de tu tarjeta.')
        return
      }
      setValidating(true)
      setCardError(null)
      try {
        onCard(await checkout.validatePromotionCard(digits))
        // El número no se conserva: ni en el estado de la compra ni en el navegador.
        setDraft('')
      } catch (error) {
        setCardError(errorMessage(toApiError(error)))
      } finally {
        setValidating(false)
      }
      return
    }
    const code = draft.trim().toUpperCase()
    if (!code) return
    if (!codes.includes(code)) onCodes([...codes, code].slice(-10))
    setDraft('')
  }

  const result = (code: string) => quote?.codes.find(item => item.code === code)
  const member = promotions.filter(item => item.clubLevel)
  const general = promotions.filter(item => !item.clubLevel)

  function renderItem(item: QuotePromotion) {
    const quantity = quantityOf(item.id)
    const blocked = item.status === 'blocked'
    const full = !blocked && addBlockReason(item, picks, promotions, mode, seatCount) !== null
    const remaining = remainingUses(item, quantity)
    const reason = shown[item.id]
    const seats = item.seatIds.map(id => seatLabel?.(id) ?? id)
    return (
      <li key={item.id}>
        <div className={cx(styles.row, blocked && styles.blocked, item.status === 'applied' && styles.applied)}>
          <span className={styles.info}>
            <strong>{item.title}</strong>
            <small>
              {[
                item.tag,
                item.requiresCode && 'Con folio',
                item.requiresCard && 'Con Mastercard'
              ].filter(Boolean).join(' · ')}
            </small>
            {/* Cuántas veces se puede elegir en esta compra (cupo, tope de boletos y folio), como en cinepolis.com. */}
            {remaining !== null && (
              <small className={styles.available}>{remaining} {remaining === 1 ? 'disponible' : 'disponibles'}</small>
            )}
            {item.description && <small className={styles.description}>{item.description}</small>}
          </span>
          <span className={styles.counter}>
            <button type="button" aria-label={`Quitar un uso de ${item.title}`} disabled={quantity === 0} onClick={() => change(item, -1)}>
              <Minus size={16} />
            </button>
            <output aria-live="polite" aria-label={`Usos de ${item.title}`}>{quantity}</output>
            <button type="button" aria-label={`Agregar ${item.title}`} aria-disabled={blocked || full}
              className={cx((blocked || full) && styles.off)} onClick={() => change(item, 1)}>
              <Plus size={16} />
            </button>
          </span>
        </div>
        {reason && <p className={styles.reason} role="alert"><CircleX size={16} aria-hidden="true" /> {reason}</p>}
        {item.status === 'applied' && (
          <p className={styles.applies}>
            {seats.length > 0
              ? `${seats.length === 1 ? 'Asiento' : 'Asientos'} ${seats.join(', ')}`
              : mode === 'food' || item.appliesTo === 'food' ? 'En tu pedido de dulcería' : 'En toda tu compra'}
            {item.discountCents > 0 && <strong> · −{formatMoney(item.discountCents)}</strong>}
          </p>
        )}
      </li>
    )
  }

  return (
    <section className={styles.panel} aria-labelledby={`${uid}-title`}>
      {!signedIn && (
        <button type="button" className={styles.club} onClick={() => openAccount('welcome')}>
          <span>
            <strong className={styles.clubBrand}><em>CLUB</em> Cinépolis</strong>
            <span>Inicia sesión para ver tus beneficios</span>
          </span>
          <ChevronRight size={20} aria-hidden="true" />
        </button>
      )}

      <h2 id={`${uid}-title`}>Agregar folios y promociones</h2>
      <div className={styles.tabs} role="tablist" aria-label="Tipo de folio o promoción">
        {TABS.map(item => (
          <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} className={cx(styles.tab, tab === item.id && styles.active)}
            onClick={() => { setTab(item.id); setDraft(''); setCardError(null) }}>
            {item.id === 'mastercard' && <CreditCard size={14} aria-hidden="true" />}{item.label}
          </button>
        ))}
      </div>

      {tab === 'mastercard' && card
        ? (
          <p className={styles.card}>
            <CircleCheck size={18} aria-hidden="true" />
            <span>Mastercard terminación <strong>{card.last4}</strong>. Paga con esta tarjeta.</span>
            <button type="button" className="btn btn-ghost btn-small" onClick={() => onCard(null)}>Quitar</button>
          </p>
        )
        : (
          <form className={styles.form} onSubmit={event => void submit(event)} noValidate>
            <label className="visually-hidden" htmlFor={`${uid}-code`}>
              {tab === 'mastercard' ? 'Número de tu tarjeta Mastercard' : 'Código de folio o promoción'}
            </label>
            {tab === 'mastercard'
              ? <input id={`${uid}-code`} className="input" inputMode="numeric" autoComplete="off" spellCheck={false} maxLength={19}
                placeholder="Número de tu tarjeta Mastercard" value={draft} onChange={event => setDraft(formatCardNumber(event.target.value))}
                aria-invalid={cardError ? true : undefined} aria-describedby={`${uid}-hint`} />
              : <input id={`${uid}-code`} className="input" autoComplete="off" spellCheck={false} maxLength={30}
                placeholder={tab === 'cinepass' ? 'Ingresa tu código Cinepass' : 'Ingresa código o promoción'} value={draft}
                onChange={event => setDraft(event.target.value.toUpperCase())} />}
            <button type="submit" className="btn btn-secondary" disabled={validating || !draft.trim()}>
              {tab === 'mastercard' ? validating ? 'Validando…' : 'Validar' : 'Aplicar'}
            </button>
          </form>
        )}
      {tab === 'mastercard' && !card && (
        <p id={`${uid}-hint`} className={styles.hint}>
          Simulación: usa una tarjeta de prueba, por ejemplo {TEST_CARD}. No guardamos el número; solo su terminación.
        </p>
      )}
      {cardError && tab === 'mastercard' && <p className="notice notice-error" role="alert">{cardError}</p>}

      {codes.length > 0 && (
        <ul className={styles.codes} role="list" aria-label="Folios agregados">
          {codes.map(code => {
            const status = result(code)
            return (
              <li key={code} className={cx(status && !status.valid && styles.invalid)}>
                {status?.valid ? <CircleCheck size={16} aria-hidden="true" /> : <TicketPercent size={16} aria-hidden="true" />}
                <span><strong>{code}</strong>{status && !status.valid && <small>{status.reason}</small>}{!status && <small>Revisando…</small>}</span>
                <button type="button" className={styles.remove} aria-label={`Quitar el folio ${code}`} onClick={() => onCodes(codes.filter(item => item !== code))}>
                  <X size={16} />
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {quote?.promotionsConflict && (
        <p className={cx('notice notice-warning', styles.conflict)} role="status">
          <TriangleAlert size={16} aria-hidden="true" /> Algunas promos no son compatibles.
        </p>
      )}

      {!quote
        ? <p className="muted">Calculando promociones…</p>
        : promotions.length === 0
          ? <p className="muted">No hay promociones para esta compra.</p>
          : (
            <>
              {/* Primero las de socios del Club, con su logo; debajo, las de todo público. */}
              {member.length > 0 && (
                <div className={styles.group}>
                  <h3 className={styles.clubHead}>
                    <span className={styles.clubBrand}><em>CLUB</em> Cinépolis</span>
                    <span>{mode === 'tickets' ? 'Boletos en mi cuenta' : 'Beneficios en mi cuenta'}</span>
                  </h3>
                  <ul className={styles.list} role="list">{member.map(renderItem)}</ul>
                </div>
              )}
              {general.length > 0 && (
                <div className={styles.group}>
                  <h3 className={styles.listTitle}>Promociones</h3>
                  <ul className={styles.list} role="list">{general.map(renderItem)}</ul>
                </div>
              )}
            </>
          )}
    </section>
  )
}
