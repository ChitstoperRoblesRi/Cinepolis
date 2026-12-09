/**
 * Acceso al Club, en la ventana del botón de usuario y en Mi cuenta. Sin contraseña: se envía un código de 6 dígitos al correo.
 * - Iniciar sesión: correo → código → entra.
 * - Crear cuenta: correo → código → elegir tarjeta digital o vincular una física → datos → crea la cuenta y entra.
 * - Vincular cuenta: igual, directo a los datos de la tarjeta física.
 * En el alta y la vinculación el código se comprueba al escribirlo (`/auth/codigo/verificar`, sin usarlo) y se usa al final,
 * junto con los datos (`/auth/registro`). Si venció mientras se llenaban los datos, se regresa a ese paso sin perderlos.
 */
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, CreditCard, Mail, Smartphone } from 'lucide-react'
import ClubMark from '@/shared/ui/ClubMark'
import { useServices } from '@/app/services'
import { appStore } from '@/app/stores/app'
import { keys } from '@/app/queries'
import { toast } from '@/shared/feedback'
import { dateInZone } from '@/shared/lib/datetime'
import { toApiError, type ApiError } from '@/shared/lib/errors'
import { errorMessage } from '@/shared/lib/messages'
import { cx } from '@/shared/lib/cx'
import type { Registration } from '@/domain/models'
import { updateMemberData } from './memberData'
import type { AccountView } from './accountPrompt'
import styles from './AccountAccess.module.css'

type Step = 'email' | 'code' | 'choose' | 'digital' | 'physical'
type Gender = NonNullable<Registration['gender']>

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const GENDERS: Gender[] = ['Hombre', 'Mujer', 'Prefiero no responder']
const RESEND_SECONDS = 60

export default function AccountAccess({ initial = 'welcome', onDone }: { initial?: AccountView; onDone?: () => void }) {
  const { account, mode } = useServices()
  const queryClient = useQueryClient()
  const [view, setView] = useState<AccountView>(initial)
  const [step, setStep] = useState<Step>('email')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [devCode, setDevCode] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [wait, setWait] = useState(0)
  const [waitEmail, setWaitEmail] = useState('')
  /** El correo del alta ya es socio: se ofrece entrar con el mismo código. */
  const [member, setMember] = useState(false)
  const [person, setPerson] = useState({ firstName: '', lastName: '', birthDate: '', gender: null as Gender | null, postalCode: '', phone: '', cardNumber: '' })
  const today = dateInZone(new Date())
  const requestedEmail = email.trim()
  const codeWait = requestedEmail.toLowerCase() === waitEmail ? wait : 0

  useEffect(() => {
    if (wait <= 0) return
    const timer = window.setTimeout(() => setWait(wait - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [wait])

  function go(next: AccountView) {
    setView(next)
    setStep('email')
    setCode('')
    setError('')
  }

  async function sendCode(event?: FormEvent) {
    event?.preventDefault()
    if (busy || codeWait > 0) return
    if (!EMAIL.test(requestedEmail)) { setError('Escribe un correo electrónico válido.'); return }
    setBusy(true)
    setError('')
    try {
      const result = await account.requestCode(requestedEmail)
      setDevCode(result.devCode)
      setWaitEmail(requestedEmail.toLowerCase())
      setWait(result.resendAfterSeconds || RESEND_SECONDS)
      setCode('')
      setStep('code')
    } catch (failure) {
      const apiError = toApiError(failure)
      if (apiError.status === 429) {
        setWaitEmail(requestedEmail.toLowerCase())
        setWait(Math.ceil(apiError.retryAfterSeconds ?? RESEND_SECONDS))
        setError('Alcanzaste el límite de solicitudes de código. Espera el tiempo indicado para volver a intentarlo.')
      } else if (apiError.status === 503) {
        setError('El envío del código por correo no está disponible por el momento. Inténtalo más tarde.')
      } else {
        setError(errorMessage(apiError))
      }
    } finally {
      setBusy(false)
    }
  }

  async function finish(run: () => Promise<Awaited<ReturnType<typeof account.verifyCode>>>, message: string, afterwards?: () => void) {
    setBusy(true)
    setError('')
    try {
      const next = await run()
      appStore.getState().setSession(next)
      afterwards?.()
      // La caché de la sesión anterior no debe mostrarse con la nueva.
      queryClient.removeQueries({ queryKey: keys.purchases() })
      queryClient.removeQueries({ queryKey: ['club'] })
      toast(message)
      onDone?.()
    } catch (failure) {
      const apiError: ApiError = toApiError(failure)
      // Código incorrecto o vencido: se vuelve a pedir sin perder los datos escritos.
      if (apiError.code === 'OTP_INVALID' && view !== 'login') {
        setStep('code')
        setCode('')
      }
      setError(errorMessage(apiError))
    } finally {
      setBusy(false)
    }
  }

  const signIn = () => finish(() => account.verifyCode(email.trim(), code.trim()), 'Sesión iniciada. ¡Bienvenido de vuelta!')

  /** En el alta y la vinculación el código se comprueba en cuanto se escribe (sin usarlo) y se avisa si el correo ya es socio. */
  async function submitCode(event: FormEvent) {
    event.preventDefault()
    if (!/^\d{6}$/.test(code.trim())) { setError('El código tiene 6 dígitos.'); return }
    setError('')
    setMember(false)
    if (view === 'login') return void signIn()
    setBusy(true)
    try {
      const checked = await account.checkCode(email.trim(), code.trim())
      if (checked?.hasAccount) {
        setMember(true)
        setError('Este correo ya tiene una cuenta Club.')
        return
      }
      setStep(view === 'link' ? 'physical' : 'choose')
    } catch (failure) {
      setError(errorMessage(toApiError(failure)))
    } finally {
      setBusy(false)
    }
  }

  function personProblem(physical: boolean): string | null {
    const { firstName, lastName, birthDate, postalCode, phone, cardNumber } = person
    if (physical && !/^\d{16}$/.test(cardNumber.replace(/\s/g, ''))) return 'El número de tarjeta tiene 16 dígitos.'
    if (!firstName.trim() || !lastName.trim() || !birthDate) return 'Completa los campos obligatorios (*).'
    if (birthDate > today) return 'La fecha de nacimiento no puede ser futura.'
    if (!physical && !/^\d{5}$/.test(postalCode.trim())) return 'El código postal tiene 5 dígitos.'
    if (!physical && !/^\d{10}$/.test(phone.replace(/\D/g, ''))) return 'Escribe tu número celular a 10 dígitos.'
    return null
  }

  function submitDigital(event: FormEvent) {
    event.preventDefault()
    const problem = personProblem(false)
    if (problem) { setError(problem); return }
    const phone = person.phone.replace(/\D/g, '')
    void finish(() => account.register!({
      email: email.trim(), code: code.trim(), firstName: person.firstName.trim(), lastName: person.lastName.trim(), birthDate: person.birthDate,
      ...(person.gender ? { gender: person.gender } : {}), postalCode: person.postalCode.trim(), phone
    }), '¡Bienvenido al Club! Tu tarjeta digital está lista.', () => {
      updateMemberData(email.trim(), () => ({ extras: { gender: person.gender, postalCode: person.postalCode.trim(), phone } }))
    })
  }

  function submitPhysical(event: FormEvent) {
    event.preventDefault()
    const problem = personProblem(true)
    if (problem) { setError(problem); return }
    void finish(() => account.linkCard({
      email: email.trim(), code: code.trim(), cardNumber: person.cardNumber.replace(/\s/g, ''),
      firstName: person.firstName.trim(), lastName: person.lastName.trim(), birthDate: person.birthDate
    }), 'Tu tarjeta quedó vinculada. Ya tienes tu Club digital.')
  }

  const field = (name: keyof typeof person) => ({
    value: person[name] ?? '',
    onChange: (event: { target: { value: string } }) => setPerson({ ...person, [name]: event.target.value })
  })
  const back = (to: Step | 'welcome') => (
    <button type="button" className={styles.back} onClick={() => { setError(''); if (to === 'welcome') go('welcome'); else setStep(to) }}>
      <ArrowLeft size={16} aria-hidden="true" /> Atrás
    </button>
  )
  const errorText = error && <p className="field-error" role="alert">{error}</p>

  if (view === 'welcome') return (
    <div className={styles.welcome}>
      <h2 className={styles.title}>Inicia sesión o crea una cuenta en <ClubMark className={styles.mark} /></h2>
      <p>¿Ya tienes tu cuenta digital con QR?</p>
      <button type="button" className="btn btn-primary btn-block" onClick={() => go('login')}>Inicia sesión</button>
      <p className={styles.or}>O<br />crea una cuenta para comenzar a disfrutar los beneficios de ser socio</p>
      <button type="button" className={`btn btn-block ${styles.outline}`} onClick={() => go('register')}>Crea tu cuenta</button>
      <hr className={styles.rule} />
      <p className={styles.small}>Si tienes una tarjeta física Club Cinépolis, actualiza a una digital</p>
      <button type="button" className={styles.linkButton} onClick={() => go('link')}>Vincular cuenta</button>
    </div>
  )

  const heading = view === 'login' ? 'Inicia sesión' : view === 'link' ? 'Vincula tu tarjeta física' : 'Crea tu cuenta'

  return (
    <div className={styles.flow}>
      {step === 'email' && (
        <form className={styles.form} noValidate onSubmit={event => void sendCode(event)}>
          {back('welcome')}
          <h2 className={styles.title}>{heading}</h2>
          <p className="muted">Te enviaremos un código de 6 dígitos a tu correo. No necesitas contraseña.</p>
          <label className="field">
            <span>Correo electrónico *</span>
            <input value={email} onChange={event => setEmail(event.target.value)} className="input" type="email" autoComplete="email" inputMode="email" required aria-invalid={Boolean(error)} disabled={busy} autoFocus />
          </label>
          {errorText}
          <button type="submit" className="btn btn-primary btn-block" disabled={busy || codeWait > 0}>
            <Mail size={18} /> {busy ? 'Enviando…' : codeWait > 0 ? `Enviar código en ${codeWait} s` : 'Enviar código'}
          </button>
        </form>
      )}

      {step === 'code' && (
        <form className={styles.form} noValidate onSubmit={event => void submitCode(event)}>
          {back('email')}
          <h2 className={styles.title}>Revisa tu correo</h2>
          <p className="muted">Escribe el código de 6 dígitos que enviamos a <strong>{email}</strong>. Vence en 5 minutos.</p>
          {mode === 'mock' && devCode && <p className="notice">Simulación: tu código es <strong>{devCode}</strong>.</p>}
          <label className="field">
            <span>Código</span>
            <input value={code} onChange={event => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} className={`input ${styles.code}`}
              inputMode="numeric" autoComplete="one-time-code" maxLength={6} required aria-invalid={Boolean(error)} autoFocus />
          </label>
          {errorText}
          {member
            ? <button type="button" className="btn btn-primary btn-block" disabled={busy} onClick={() => void signIn()}>{busy ? 'Entrando…' : 'Entrar con este código'}</button>
            : (
              <button type="submit" className="btn btn-primary btn-block" disabled={busy || code.length !== 6}>
                {busy ? 'Verificando…' : view === 'login' ? 'Entrar' : 'Continuar'}
              </button>
            )}
          <button type="button" className={styles.linkButton} disabled={busy || codeWait > 0} onClick={() => void sendCode()}>
            {codeWait > 0 ? `Reenviar código en ${codeWait} s` : 'Reenviar código'}
          </button>
          {view === 'login' && <p className={styles.small}>¿Aún no eres socio? <button type="button" className={styles.inline} onClick={() => go('register')}>Crea tu cuenta</button></p>}
        </form>
      )}

      {step === 'choose' && (
        <div className={styles.form}>
          {back('code')}
          <h2 className={styles.title}>¿Cómo quieres tu Club?</h2>
          <Choice icon={<Smartphone size={26} />} title="Obtener tarjeta digital" text="Tu tarjeta con código QR, lista al momento." onClick={() => setStep('digital')} />
          <Choice icon={<CreditCard size={26} />} title="Vincular tarjeta física" text="Conserva tu nivel, puntos y visitas." onClick={() => setStep('physical')} />
        </div>
      )}

      {step === 'digital' && (
        <form className={styles.form} noValidate onSubmit={submitDigital}>
          {back('choose')}
          <h2 className={styles.title}>Tu tarjeta digital</h2>
          <p className={styles.email}><Mail size={16} aria-hidden="true" /> {email}</p>
          <div className={styles.pair}>
            <Field label="Nombre *"><input {...field('firstName')} className="input" autoComplete="given-name" maxLength={100} required /></Field>
            <Field label="Apellido(s) *"><input {...field('lastName')} className="input" autoComplete="family-name" maxLength={150} required /></Field>
          </div>
          <Field label="Fecha de nacimiento *"><input {...field('birthDate')} type="date" className="input" autoComplete="bday" max={today} required /></Field>
          <div className={styles.genders} role="radiogroup" aria-label="Género">
            {GENDERS.map(gender => (
              <button key={gender} type="button" role="radio" aria-checked={person.gender === gender} className={cx(styles.gender, person.gender === gender && styles.picked)}
                onClick={() => setPerson({ ...person, gender: person.gender === gender ? null : gender })}>{gender}</button>
            ))}
          </div>
          <Field label="Código postal *"><input {...field('postalCode')} className="input" inputMode="numeric" autoComplete="postal-code" maxLength={5} required /></Field>
          <Field label="Número celular a 10 dígitos *"><input {...field('phone')} className="input" type="tel" inputMode="tel" autoComplete="tel-national" maxLength={14} required /></Field>
          {errorText}
          <button type="submit" className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Creando tu cuenta…' : 'Crear cuenta'}</button>
          <Terms />
        </form>
      )}

      {step === 'physical' && (
        <form className={styles.form} noValidate onSubmit={submitPhysical}>
          {back(view === 'link' ? 'code' : 'choose')}
          <h2 className={styles.title}>Vincula tu tarjeta física</h2>
          <p className={styles.email}><Mail size={16} aria-hidden="true" /> {email}</p>
          <Field label="Número de tarjeta *">
            <input {...field('cardNumber')} className="input" inputMode="numeric" autoComplete="off" maxLength={19} placeholder="16 dígitos" required />
          </Field>
          <div className={styles.pair}>
            <Field label="Nombre *"><input {...field('firstName')} className="input" autoComplete="given-name" maxLength={100} required /></Field>
            <Field label="Apellido(s) *"><input {...field('lastName')} className="input" autoComplete="family-name" maxLength={150} required /></Field>
          </div>
          <Field label="Fecha de nacimiento *"><input {...field('birthDate')} type="date" className="input" autoComplete="bday" max={today} required /></Field>
          {errorText}
          <button type="submit" className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Vinculando…' : 'Vincular tarjeta'}</button>
          <Terms />
        </form>
      )}
    </div>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>
}

function Choice({ icon, title, text, onClick }: { icon: ReactNode; title: string; text: string; onClick: () => void }) {
  return (
    <button type="button" className={styles.choice} onClick={onClick}>
      <span className={styles.choiceIcon} aria-hidden="true">{icon}</span>
      <span><strong>{title}</strong><small>{text}</small></span>
    </button>
  )
}

function Terms() {
  return (
    <p className={styles.terms}>
      Al continuar, aceptas nuestros <Link to="/legal/terminos">Términos y Condiciones</Link> y <Link to="/legal/privacidad">Aviso de privacidad</Link>.
    </p>
  )
}
