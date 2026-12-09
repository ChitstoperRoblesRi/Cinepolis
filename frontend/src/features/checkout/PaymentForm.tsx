import { useEffect, useId, useImperativeHandle, useRef, useState, type Ref } from 'react'
import { Link } from 'react-router'
import { ShieldCheck } from 'lucide-react'
import type { Customer, PointsUse, Quote } from '@/domain/models'
import { useConfig } from '@/app/services'
import CardEntryForm from '@/features/account/CardEntryForm'
import { useMemberData, type SavedCard } from '@/features/account/memberData'
import { cx } from '@/shared/lib/cx'
import { formatMoney, formatPoints } from '@/shared/lib/money'
import styles from './PaymentForm.module.css'

export interface PaymentFormHandle {
  /** Marca todo como tocado, lleva al primer campo con error y devuelve los datos si son válidos. */
  submit(): { customer: Customer; method: string; points: PointsUse | null; termsAccepted: true; cardLast4?: string } | null
}

/** La API del equipo aún no integra un proveedor: al pagar, la venta se registra sin cobro. */
const HINTS = {
  mock: 'Simulación: al confirmar se registra la compra en este navegador, sin cobro.',
  cinepolis: 'Pago real pendiente de integrar: al confirmar se registra la venta sin cobro.'
}

/** Saldo del socio y la cotización vigente (boletos, alimentos, cargos y total). */
export interface PointsInfo { balanceCents: number; quote: Quote }

interface PointsTicket { id: string; seatIds: string[]; label: string; cents: number }

/** Lo que se puede pagar con puntos según la cotización. */
export function pointsOptions(quote: Quote): { tickets: PointsTicket[]; foodCents: number } {
  const available = new Map(quote.lines.flatMap(line => {
    if (line.kind !== 'ticket' || !line.seatId) return []
    const cents = Math.max(0, line.totalCents - (line.discountCents ?? 0)) + (line.extraCents ?? 0) + (line.serviceFeeCents ?? 0)
    return [[line.seatId, { cents, description: line.description, detail: line.detail }] as const]
  }))
  const tickets: PointsTicket[] = []
  for (const promo of quote.promotions) {
    if (promo.status !== 'applied' || promo.seatsPerUse < 1) continue
    for (let offset = 0; offset < promo.seatIds.length; offset += promo.seatsPerUse) {
      const seatIds = promo.seatIds.slice(offset, offset + promo.seatsPerUse)
      const group = seatIds.flatMap(id => available.get(id) ?? [])
      if (group.length !== promo.seatsPerUse) continue
      const cents = group.reduce((sum, line) => sum + line.cents, 0)
      if (cents > 0) tickets.push({ id: `${promo.id}:${seatIds.join(',')}`, seatIds, label: `${promo.title} · ${group.map(line => line.detail).join(' y ')}`, cents })
      seatIds.forEach(id => available.delete(id))
    }
  }
  available.forEach((line, id) => {
    if (line.cents > 0) tickets.push({ id, seatIds: [id], label: `${line.description} · ${line.detail}`, cents: line.cents })
  })
  const foodCents = Math.max(0, quote.lines.filter(line => line.kind === 'product').reduce((sum, line) => sum + line.totalCents, 0) - quote.foodDiscountCents)
  return { tickets, foodCents }
}

type Touched = Record<'firstName' | 'lastName' | 'email' | 'accepted', boolean>

interface Props {
  initialEmail: string | null
  member?: Customer | null
  memberRequired?: boolean
  retryProfile?: () => void
  busy?: boolean
  /** Saldo del socio y cotización; sin sesión de Club no se ofrece pagar con puntos. */
  points?: PointsInfo | null
  promotionCardLast4?: string | null
  ref?: Ref<PaymentFormHandle>
}

export default function PaymentForm({ initialEmail, member = null, memberRequired = false, retryProfile, busy = false, points = null, promotionCardLast4 = null, ref }: Props) {
  const config = useConfig()
  const uid = useId()
  const root = useRef<HTMLDivElement>(null)
  const terms = useRef<HTMLInputElement>(null)
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [email, setEmail] = useState(initialEmail ?? '')
  const [pointTicketIds, setPointTicketIds] = useState<string[]>([])
  const [foodPoints, setFoodPoints] = useState(0)
  const [cardChoice, setCardChoice] = useState<string | null>(null)
  const [enteredCard, setEnteredCard] = useState<SavedCard | null>(null)
  const [paymentChecked, setPaymentChecked] = useState(false)
  const { cards } = useMemberData(member?.email ?? null)
  const defaultCard = promotionCardLast4 ? 'validated' : cards[0]?.id ?? 'simulation'
  const choice = cardChoice !== null && (cardChoice === 'new' || (cardChoice === 'entered' && enteredCard) || cards.some(card => card.id === cardChoice))
    ? cardChoice : defaultCard
  const cardLast4 = cards.find(card => card.id === choice)?.last4
    ?? (choice === 'validated' ? promotionCardLast4 : choice === 'entered' ? enteredCard?.last4 : undefined)
  const options = points ? pointsOptions(points.quote) : { tickets: [], foodCents: 0 }
  const balance = points?.balanceCents ?? 0
  // Solo cuentan los boletos que siguen en la compra; los alimentos, hasta su importe y el saldo.
  const chosenTickets = options.tickets.filter(ticket => pointTicketIds.includes(ticket.id))
  const ticketPoints = chosenTickets.reduce((sum, ticket) => sum + ticket.cents, 0)
  const maxFood = Math.max(0, Math.min(options.foodCents, Math.floor((balance - ticketPoints) / 100) * 100))
  const foodUsed = Math.min(foodPoints, maxFood)
  const pointsUsed = ticketPoints + foodUsed
  const total = points?.quote.totalCents ?? 0
  const moneyLeft = Math.max(0, total - pointsUsed)
  const allWithPoints = points !== null && pointsUsed > 0 && pointsUsed <= balance && moneyLeft === 0
  const method = allWithPoints ? 'points' : 'card'
  const pointsUse: PointsUse | null = pointsUsed > 0 && !allWithPoints ? { seatIds: chosenTickets.flatMap(ticket => ticket.seatIds), foodCents: foodUsed } : null
  const toggleTicket = (key: string) => setPointTicketIds(current => current.includes(key) ? current.filter(id => id !== key) : [...current, key])
  const cardProblem = allWithPoints ? '' : choice === 'new' ? 'Confirma los datos con «Usar tarjeta» para continuar.'
    : promotionCardLast4 && cardLast4 !== promotionCardLast4 ? 'Selecciona la Mastercard validada para esta promoción o valida la tarjeta en Promociones.' : ''
  const [accepted, setAccepted] = useState(false)
  const [touched, setTouched] = useState<Touched>({ firstName: false, lastName: false, email: false, accepted: false })
  const [focusError, setFocusError] = useState(0)
  const touch = (key: keyof Touched) => setTouched(current => current[key] ? current : { ...current, [key]: true })
  const profilePending = memberRequired && !member
  const readOnly = Boolean(memberRequired || member || busy)
  const customer = member ?? { firstName, lastName, email }

  const errors = {
    firstName: !member && customer.firstName.trim().length < 2 ? 'Escribe tu nombre.' : '',
    lastName: !member && customer.lastName.trim().length < 2 ? 'Escribe tu apellido.' : '',
    email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email.trim()) && customer.email.trim().length <= 150 ? '' : 'Escribe un correo válido.',
    accepted: accepted ? '' : 'Acepta los términos para continuar.'
  }

  // El foco va al primer campo con error después de que se pintan los errores.
  useEffect(() => {
    if (focusError) root.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }, [focusError])

  useImperativeHandle(ref, () => ({
    submit() {
      if (!config.features.onlinePayments || profilePending || busy) return null
      const checked = terms.current?.checked === true
      setAccepted(checked)
      setPaymentChecked(true)
      setTouched({ firstName: true, lastName: true, email: true, accepted: true })
      if (!checked || errors.firstName || errors.lastName || errors.email || cardProblem || pointsUsed > balance) {
        setFocusError(count => count + 1)
        return null
      }
      return { customer: { firstName: customer.firstName.trim(), lastName: customer.lastName.trim(), email: customer.email.trim() },
        method, points: pointsUse, termsAccepted: true, ...(method === 'card' && cardLast4 ? { cardLast4 } : {}) }
    }
  }))

  return (
    <div ref={root} className={styles.payment}>
      {!config.features.onlinePayments && (
        <p className="notice notice-warning" role="status">
          Los pagos en línea están suspendidos por el momento. Tus asientos siguen apartados mientras dure el tiempo; también puedes comprar en taquilla.
        </p>
      )}
      <p className={styles.requiredNote}>Todos los campos son obligatorios <span className={styles.required} aria-hidden="true">*</span></p>
      <fieldset className={styles.group}>
        <legend>Tus datos</legend>
        {profilePending && (retryProfile
          ? <div className="notice notice-error" role="alert">No pudimos cargar tu perfil Club. <button type="button" className="btn btn-secondary btn-small" onClick={retryProfile}>Reintentar</button></div>
          : <p className="muted" role="status">Cargando tus datos de Club…</p>)}
        <div className={styles.fields}>
          <div className="field">
            <label htmlFor={`${uid}-nombre`}>Nombre <span className={styles.required} aria-hidden="true">*</span></label>
            <input id={`${uid}-nombre`} value={customer.firstName} readOnly={readOnly} onChange={event => setFirstName(event.target.value)} className="input" autoComplete="given-name" required
              aria-invalid={touched.firstName && !!errors.firstName} aria-describedby={`${uid}-nombre-error`} onBlur={() => touch('firstName')} />
            <small id={`${uid}-nombre-error`} className={styles.nameError}>{touched.firstName ? errors.firstName : ''}</small>
          </div>
          <div className="field">
            <label htmlFor={`${uid}-apellido`}>Apellido <span className={styles.required} aria-hidden="true">*</span></label>
            <input id={`${uid}-apellido`} value={customer.lastName} readOnly={readOnly} onChange={event => setLastName(event.target.value)} className="input" autoComplete="family-name" required
              aria-invalid={touched.lastName && !!errors.lastName} aria-describedby={`${uid}-apellido-error`} onBlur={() => touch('lastName')} />
            <small id={`${uid}-apellido-error`} className={styles.nameError}>{touched.lastName ? errors.lastName : ''}</small>
          </div>
          <div className={`field ${styles.wide}`}>
            <label htmlFor={`${uid}-correo`}>Correo electrónico <span className={styles.required} aria-hidden="true">*</span></label>
            <input id={`${uid}-correo`} value={customer.email} readOnly={readOnly} onChange={event => setEmail(event.target.value)} className="input" type="email" autoComplete="email" inputMode="email" required
              aria-invalid={touched.email && !!errors.email} aria-describedby={`${uid}-correo-ayuda`} onBlur={() => touch('email')} />
            {touched.email && errors.email
              ? <small id={`${uid}-correo-ayuda`} className="field-error">{errors.email}</small>
              : <small id={`${uid}-correo-ayuda`} className="muted">Ahí enviaremos tu comprobante y podrás consultar tus compras.</small>}
          </div>
        </div>
      </fieldset>
      {points && (options.tickets.length > 0 || options.foodCents > 0) && (
        <fieldset className={styles.group}>
          <legend>Puntos del Club</legend>
          <p className={styles.pointsHelp}>
            Tienes <strong>{formatPoints(balance)}</strong> puntos (1 punto = $1).
            {options.tickets.length > 0 && ' Puedes pagar boletos y promociones con sus cargos de servicio y extras, como los lentes 3D.'}
            {options.foodCents > 0 && ' En alimentos puedes usar los puntos que quieras.'}
          </p>
          {options.tickets.map(ticket => {
            const checked = pointTicketIds.includes(ticket.id)
            const short = !checked && ticketPoints + ticket.cents > balance
            return (
              <label key={ticket.id} className={cx(styles.method, checked && styles.checked, short && styles.off)}>
                <input type="checkbox" checked={checked} disabled={short || busy} onChange={() => toggleTicket(ticket.id)} />
                <span>
                  <strong>Pagar con puntos: {ticket.label}</strong>
                  <small>{formatPoints(ticket.cents)} puntos{short ? ' · No te alcanzan los puntos' : ''}</small>
                </span>
              </label>
            )
          })}
          {options.foodCents > 0 && (
            <div className={`field ${styles.foodPoints}`}>
              <label htmlFor={`${uid}-puntos-alimentos`}>Puntos para tus alimentos</label>
              <div className={styles.foodRow}>
                <input id={`${uid}-puntos-alimentos`} className="input" type="number" inputMode="numeric" min={0} max={maxFood / 100} step={1}
                  value={foodUsed / 100} aria-describedby={`${uid}-puntos-alimentos-ayuda`}
                  onChange={event => setFoodPoints(Math.max(0, Math.floor(Number(event.target.value) || 0)) * 100)} />
                <button type="button" className="btn btn-secondary btn-small" disabled={maxFood === 0 || foodUsed === maxFood} onClick={() => setFoodPoints(maxFood)}>Usar el máximo</button>
              </div>
              <small id={`${uid}-puntos-alimentos-ayuda`} className="muted">
                Tus alimentos suman {formatMoney(options.foodCents)}; puedes usar hasta {formatPoints(maxFood)} puntos.
              </small>
            </div>
          )}
          <p className={styles.split} role="status">
            Con puntos: <strong>{formatPoints(pointsUsed)}</strong> · {allWithPoints ? 'Toda la compra se paga con puntos.' : <>Con tarjeta: <strong>{formatMoney(moneyLeft)}</strong></>}
          </p>
          {pointsUsed > balance && <p className="field-error" role="alert">El importe seleccionado supera tu saldo. Ajusta los boletos o promociones que pagarás con puntos.</p>}
        </fieldset>
      )}
      {!allWithPoints && (
        <fieldset className={styles.group}>
          <legend>Método de pago</legend>
          <label className={cx(styles.method, styles.checked)}>
            <input type="radio" name={`${uid}-metodo`} value={method} checked readOnly />
            <span><strong>Tarjeta de crédito o débito</strong><small>{HINTS[config.apiMode]}</small></span>
          </label>
          <label className={`field ${styles.cardPicker}`}>
            <span>Tarjeta para el pago</span>
            <select className="input" value={choice} disabled={busy} aria-invalid={paymentChecked && Boolean(cardProblem)}
              aria-describedby={paymentChecked && cardProblem ? `${uid}-tarjeta-error` : undefined} onChange={event => setCardChoice(event.target.value)}>
              {promotionCardLast4 && <option value="validated">Mastercard de la promoción · •••• {promotionCardLast4}</option>}
              {cards.map(card => <option key={card.id} value={card.id}>{card.alias} · {card.brand} •••• {card.last4}</option>)}
              {!promotionCardLast4 && !cards.length && <option value="simulation">Tarjeta de simulación</option>}
              {enteredCard && <option value="entered">{enteredCard.brand} •••• {enteredCard.last4} · Esta compra</option>}
              <option value="new">Ingresar una tarjeta nueva</option>
            </select>
          </label>
          {choice === 'new' && <CardEntryForm disabled={busy} onConfirm={card => { setEnteredCard(card); setCardChoice('entered') }} onCancel={() => setCardChoice(null)} />}
          {paymentChecked && cardProblem && <p id={`${uid}-tarjeta-error`} className="field-error" role="alert">{cardProblem}</p>}
          <p className={styles.secure}><ShieldCheck size={16} aria-hidden="true" /> Usa datos de prueba. Solo se envían los últimos 4 dígitos.</p>
        </fieldset>
      )}
      <div className={styles.termsBlock}>
        <div className={styles.terms}>
          <input id={`${uid}-terminos`} ref={terms} type="checkbox" required checked={accepted} disabled={busy}
            aria-labelledby={`${uid}-terminos-texto`} aria-invalid={touched.accepted && !!errors.accepted}
            aria-describedby={`${uid}-terminos-error`} onChange={event => { setAccepted(event.currentTarget.checked); touch('accepted') }} onBlur={() => touch('accepted')} />
          <span id={`${uid}-terminos-texto`}><label htmlFor={`${uid}-terminos`}>Acepto los </label><Link to="/legal/terminos" target="_blank">términos de uso</Link> y el <Link to="/legal/privacidad" target="_blank">aviso de privacidad</Link>. <span className={styles.required} aria-hidden="true">*</span></span>
        </div>
        <small id={`${uid}-terminos-error`} className="field-error">{touched.accepted ? errors.accepted : ''}</small>
      </div>
    </div>
  )
}
