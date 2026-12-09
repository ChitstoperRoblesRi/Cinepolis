/**
 * Datos del comprador y método de pago. Nunca se piden datos de tarjeta aquí:
 * con la pasarela real, el pago ocurre en la página o el marco del proveedor.
 * Con sesión de socio se pueden usar puntos del Club: boletos completos, cada uno por separado (con su cargo por lentes),
 * y la parte que se quiera de los alimentos. El cargo por servicio y lo demás se pagan con tarjeta; si los puntos cubren
 * todo, la compra se paga solo con puntos.
 */
import { useEffect, useId, useImperativeHandle, useRef, useState, type Ref } from 'react'
import { Link } from 'react-router'
import { ShieldCheck } from 'lucide-react'
import type { Customer, PointsUse, Quote } from '@/domain/models'
import { useConfig } from '@/app/services'
import { cx } from '@/shared/lib/cx'
import { formatMoney, formatPoints } from '@/shared/lib/money'
import styles from './PaymentForm.module.css'

export interface PaymentFormHandle {
  /** Marca todo como tocado, lleva al primer campo con error y devuelve los datos si son válidos. */
  submit(): { customer: Customer; method: string; points: PointsUse | null; termsAccepted: true } | null
}

/** La API del equipo aún no integra un proveedor: al pagar, la venta se registra sin cobro. */
const HINTS = {
  mock: 'Simulación: al confirmar se registra la compra en este navegador, sin cobro.',
  cinepolis: 'Pago real pendiente de integrar: al confirmar se registra la venta sin cobro.'
}

/** Saldo del socio y la cotización vigente (boletos, alimentos, cargos y total). */
export interface PointsInfo { balanceCents: number; quote: Quote }

interface PointsTicket { seatId: string; label: string; cents: number }

/** Lo que se puede pagar con puntos según la cotización. */
export function pointsOptions(quote: Quote): { tickets: PointsTicket[]; foodCents: number } {
  // Primero las promociones: cada boleto vale su precio con descuento y uno gratis por promoción no se paga con puntos.
  const tickets = quote.lines.flatMap(line => {
    const discount = line.discountCents ?? 0
    if (line.kind !== 'ticket' || !line.seatId || (line.totalCents > 0 && discount >= line.totalCents)) return []
    return [{ seatId: line.seatId, label: `${line.description} · ${line.detail}`, cents: line.totalCents - discount + (line.extraCents ?? 0) }]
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
  ref?: Ref<PaymentFormHandle>
}

export default function PaymentForm({ initialEmail, member = null, memberRequired = false, retryProfile, busy = false, points = null, ref }: Props) {
  const config = useConfig()
  const uid = useId()
  const root = useRef<HTMLDivElement>(null)
  const terms = useRef<HTMLInputElement>(null)
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [email, setEmail] = useState(initialEmail ?? '')
  const [pointSeats, setPointSeats] = useState<string[]>([])
  const [foodPoints, setFoodPoints] = useState(0)
  const options = points ? pointsOptions(points.quote) : { tickets: [], foodCents: 0 }
  const balance = points?.balanceCents ?? 0
  // Solo cuentan los boletos que siguen en la compra; los alimentos, hasta su importe y el saldo.
  const chosenTickets = options.tickets.filter(ticket => pointSeats.includes(ticket.seatId))
  const ticketPoints = chosenTickets.reduce((sum, ticket) => sum + ticket.cents, 0)
  const maxFood = Math.max(0, Math.min(options.foodCents, Math.floor((balance - ticketPoints) / 100) * 100))
  const foodUsed = Math.min(foodPoints, maxFood)
  const pointsUsed = ticketPoints + foodUsed
  const total = points?.quote.totalCents ?? 0
  const moneyLeft = Math.max(0, total - pointsUsed)
  const allWithPoints = points !== null && pointsUsed > 0 && moneyLeft === 0
  const method = allWithPoints ? 'points' : 'card'
  const pointsUse: PointsUse | null = pointsUsed > 0 && !allWithPoints ? { seatIds: chosenTickets.map(ticket => ticket.seatId), foodCents: foodUsed } : null
  const toggleSeat = (seatId: string) => setPointSeats(current => current.includes(seatId) ? current.filter(id => id !== seatId) : [...current, seatId])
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
      setTouched({ firstName: true, lastName: true, email: true, accepted: true })
      if (!checked || errors.firstName || errors.lastName || errors.email) {
        setFocusError(count => count + 1)
        return null
      }
      return { customer: { firstName: customer.firstName.trim(), lastName: customer.lastName.trim(), email: customer.email.trim() },
        method, points: pointsUse, termsAccepted: true }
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
            {options.tickets.length > 0 && ' Cada boleto se paga completo con puntos, por separado.'}
            {options.foodCents > 0 && ' En alimentos puedes usar los puntos que quieras.'}
            {points.quote.serviceFeeCents > 0 && ' El cargo por servicio se paga con tarjeta.'}
          </p>
          {options.tickets.map(ticket => {
            const checked = pointSeats.includes(ticket.seatId)
            const short = !checked && ticketPoints + ticket.cents > balance
            return (
              <label key={ticket.seatId} className={cx(styles.method, checked && styles.checked, short && styles.off)}>
                <input type="checkbox" checked={checked} disabled={short} onChange={() => toggleSeat(ticket.seatId)} />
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
        </fieldset>
      )}
      {!allWithPoints && (
        <fieldset className={styles.group}>
          <legend>Método de pago</legend>
          <label className={cx(styles.method, styles.checked)}>
            <input type="radio" name={`${uid}-metodo`} value={method} checked readOnly />
            <span><strong>Tarjeta de crédito o débito</strong><small>{HINTS[config.apiMode]}</small></span>
          </label>
          <p className={styles.secure}><ShieldCheck size={16} aria-hidden="true" /> Este sitio no recibe ni guarda datos de tarjeta.</p>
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
