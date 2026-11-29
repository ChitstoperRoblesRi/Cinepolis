/**
 * Datos del comprador y método de pago. Nunca se piden datos de tarjeta aquí:
 * con la pasarela real, el pago ocurre en la página o el marco del proveedor.
 */
import { useEffect, useId, useImperativeHandle, useRef, useState, type Ref } from 'react'
import { Link } from 'react-router'
import { ShieldCheck } from 'lucide-react'
import type { Customer } from '@/domain/models'
import { useConfig } from '@/app/services'
import { cx } from '@/shared/lib/cx'
import { formatPoints } from '@/shared/lib/money'
import styles from './PaymentForm.module.css'

export interface PaymentFormHandle {
  /** Marca todo como tocado, lleva al primer campo con error y devuelve los datos si son válidos. */
  submit(): { customer: Customer; method: string } | null
}

/** La API del equipo aún no integra un proveedor: al pagar, la venta se registra sin cobro. */
const HINTS = {
  mock: 'Simulación: al confirmar se registra la compra en este navegador, sin cobro.',
  cinepolis: 'Pago real pendiente de integrar: al confirmar se registra la venta sin cobro.'
}

export interface PointsInfo { balanceCents: number; totalCents: number }

type Touched = Record<'firstName' | 'lastName' | 'email' | 'accepted', boolean>

interface Props {
  initialEmail: string | null
  /** Saldo del socio y total a pagar; sin sesión de Club no se ofrece pagar con puntos. */
  points?: PointsInfo | null
  ref?: Ref<PaymentFormHandle>
}

export default function PaymentForm({ initialEmail, points = null, ref }: Props) {
  const config = useConfig()
  const uid = useId()
  const root = useRef<HTMLDivElement>(null)
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [email, setEmail] = useState(initialEmail ?? '')
  const [wantsPoints, setWantsPoints] = useState(false)
  const enoughPoints = points !== null && points.balanceCents >= points.totalCents
  const usePointsNow = wantsPoints && enoughPoints
  const method = usePointsNow ? 'points' : 'card'
  const [accepted, setAccepted] = useState(false)
  const [touched, setTouched] = useState<Touched>({ firstName: false, lastName: false, email: false, accepted: false })
  const [focusError, setFocusError] = useState(0)
  const touch = (key: keyof Touched) => setTouched(current => current[key] ? current : { ...current, [key]: true })

  const errors = {
    firstName: firstName.trim().length < 2 ? 'Escribe tu nombre.' : '',
    lastName: lastName.trim().length < 2 ? 'Escribe tu apellido.' : '',
    email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ? '' : 'Escribe un correo válido.',
    accepted: accepted ? '' : 'Acepta los términos para continuar.'
  }
  const valid = Object.values(errors).every(value => !value)

  // El foco va al primer campo con error después de que se pintan los errores.
  useEffect(() => {
    if (focusError) root.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }, [focusError])

  useImperativeHandle(ref, () => ({
    submit() {
      if (!config.features.onlinePayments) return null
      setTouched({ firstName: true, lastName: true, email: true, accepted: true })
      if (!valid) {
        setFocusError(count => count + 1)
        return null
      }
      return { customer: { firstName: firstName.trim(), lastName: lastName.trim(), email: email.trim() }, method }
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
        <div className={styles.fields}>
          <div className="field">
            <label htmlFor={`${uid}-nombre`}>Nombre <span className={styles.required} aria-hidden="true">*</span></label>
            <input id={`${uid}-nombre`} value={firstName} onChange={event => setFirstName(event.target.value)} className="input" autoComplete="given-name" required
              aria-invalid={touched.firstName && !!errors.firstName} aria-describedby={`${uid}-nombre-error`} onBlur={() => touch('firstName')} />
            <small id={`${uid}-nombre-error`} className="field-error">{touched.firstName ? errors.firstName : ''}</small>
          </div>
          <div className="field">
            <label htmlFor={`${uid}-apellido`}>Apellido <span className={styles.required} aria-hidden="true">*</span></label>
            <input id={`${uid}-apellido`} value={lastName} onChange={event => setLastName(event.target.value)} className="input" autoComplete="family-name" required
              aria-invalid={touched.lastName && !!errors.lastName} aria-describedby={`${uid}-apellido-error`} onBlur={() => touch('lastName')} />
            <small id={`${uid}-apellido-error`} className="field-error">{touched.lastName ? errors.lastName : ''}</small>
          </div>
          <div className={`field ${styles.wide}`}>
            <label htmlFor={`${uid}-correo`}>Correo electrónico <span className={styles.required} aria-hidden="true">*</span></label>
            <input id={`${uid}-correo`} value={email} onChange={event => setEmail(event.target.value)} className="input" type="email" autoComplete="email" inputMode="email" required
              aria-invalid={touched.email && !!errors.email} aria-describedby={`${uid}-correo-ayuda`} onBlur={() => touch('email')} />
            {touched.email && errors.email
              ? <small id={`${uid}-correo-ayuda`} className="field-error">{errors.email}</small>
              : <small id={`${uid}-correo-ayuda`} className="muted">Ahí enviaremos tu comprobante y podrás consultar tus compras.</small>}
          </div>
        </div>
      </fieldset>
      {points && (
        <fieldset className={styles.group}>
          <legend>Puntos del Club</legend>
          <label className={cx(styles.method, usePointsNow && styles.checked)}>
            <input type="checkbox" checked={usePointsNow} disabled={!enoughPoints} onChange={event => setWantsPoints(event.target.checked)} />
            <span>
              <strong>Pagar con mis puntos</strong>
              <small>
                Tienes {formatPoints(points.balanceCents)} puntos. {enoughPoints
                  ? `Se usarán ${formatPoints(points.totalCents)}.`
                  : `Necesitas ${formatPoints(points.totalCents)} para cubrir el total.`}
              </small>
            </span>
          </label>
        </fieldset>
      )}
      {!usePointsNow && (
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
        <label className={styles.terms}>
          <input type="checkbox" required checked={accepted} aria-invalid={touched.accepted && !!errors.accepted}
            aria-describedby={`${uid}-terminos-error`} onChange={event => { setAccepted(event.target.checked); touch('accepted') }} onBlur={() => touch('accepted')} />
          <span>Acepto los <Link to="/legal/terminos" target="_blank">términos de uso</Link> y el <Link to="/legal/privacidad" target="_blank">aviso de privacidad</Link>. <span className={styles.required} aria-hidden="true">*</span></span>
        </label>
        <small id={`${uid}-terminos-error`} className="field-error">{touched.accepted ? errors.accepted : ''}</small>
      </div>
    </div>
  )
}
