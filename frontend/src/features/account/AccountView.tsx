/**
 * Acceso sin contraseña con código de un solo uso al correo (tabla otp_verificacion).
 * Las compras de invitado de este navegador se ven sin iniciar sesión.
 */
import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { LogOut, Mail } from 'lucide-react'
import StateView from '@/shared/ui/StateView'
import { useConfig, useServices } from '@/app/services'
import { appStore, useAppStore } from '@/app/stores/app'
import { keys, useMyPurchases } from '@/app/queries'
import { PURCHASE_STATUS_LABELS } from '@/domain/labels'
import { dateInZone, formatDateTime } from '@/shared/lib/datetime'
import { formatMoney } from '@/shared/lib/money'
import { toApiError } from '@/shared/lib/errors'
import { errorMessage } from '@/shared/lib/messages'
import { toast } from '@/shared/feedback'
import styles from './AccountView.module.css'

export default function AccountView() {
  const { account, mode } = useServices()
  const config = useConfig()
  const session = useAppStore(state => state.session)
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  // Desde la página del Club: al entrar o crear la cuenta se regresa ahí.
  const [query] = useSearchParams()
  const toClub = query.get('destino') === 'club'
  const purchases = useMyPurchases()

  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [step, setStep] = useState<'email' | 'code'>('email')
  const [devCode, setDevCode] = useState<string | null>(null)
  // Alta en Club: se elige antes de enviar el código, porque el backend lo da por usado al primer intento correcto.
  const [newMember, setNewMember] = useState(false)
  const [profile, setProfile] = useState({ username: '', firstName: '', lastName: '', birthDate: '' })
  const canRegister = typeof account.register === 'function'
  const today = dateInZone(new Date())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const signedIn = session.kind === 'customer'

  async function requestCode(event: FormEvent) {
    event.preventDefault()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError('Escribe un correo válido.'); return }
    setBusy(true)
    setError('')
    try {
      const result = await account.requestCode(email.trim())
      setDevCode(result.devCode)
      setStep('code')
    } catch (failure) {
      setError(errorMessage(toApiError(failure)))
    } finally {
      setBusy(false)
    }
  }

  function profileProblem(): string | null {
    const { username, firstName, lastName, birthDate } = profile
    if (!username.trim() || !firstName.trim() || !lastName.trim() || !birthDate) return 'Completa tus datos para crear la cuenta.'
    if (birthDate > today) return 'La fecha de nacimiento no puede ser futura.'
    return null
  }

  async function verify(event: FormEvent) {
    event.preventDefault()
    const registering = newMember && canRegister
    const problem = registering ? profileProblem() : null
    if (problem) { setError(problem); return }
    setBusy(true)
    setError('')
    try {
      const next = registering
        ? await account.register!({
          email: email.trim(), code: code.trim(), username: profile.username.trim(),
          firstName: profile.firstName.trim(), lastName: profile.lastName.trim(), birthDate: profile.birthDate
        })
        : await account.verifyCode(email.trim(), code.trim())
      appStore.getState().setSession(next)
      // La caché de la sesión anterior no debe mostrarse con la nueva.
      queryClient.removeQueries({ queryKey: keys.purchases() })
      toast(registering ? 'Cuenta Club creada. Sesión iniciada.' : 'Sesión iniciada.')
      if (toClub) void navigate('/club')
    } catch (failure) {
      setError(errorMessage(toApiError(failure)))
    } finally {
      setBusy(false)
    }
  }

  async function signOut() {
    appStore.getState().setSession(await account.signOut())
    queryClient.clear()
    setStep('email')
    setCode('')
    toast('Sesión cerrada.', 'info')
  }

  return (
    <div className={`container page ${styles.grid}`}>
      <section className={`card ${styles.access}`}>
        {signedIn
          ? (
            <>
              <p className="eyebrow">Mi cuenta</p>
              <h1>Hola</h1>
              <p className="muted">Sesión iniciada como <strong>{session.email}</strong>.</p>
              <Link to="/club" className="btn btn-primary">Ir a mi Club</Link>
              <button type="button" className="btn btn-secondary" onClick={() => void signOut()}><LogOut size={18} /> Cerrar sesión</button>
            </>
          )
          : !config.features.accounts
            ? (
              <>
                <p className="eyebrow">Mi cuenta</p>
                <h1>Tus compras</h1>
                <p className="muted">El acceso con correo no está disponible por ahora. Aquí ves las compras hechas desde este navegador; tus boletos también llegan por correo.</p>
              </>
            )
            : (
              <>
                <p className="eyebrow">Mi cuenta</p>
                <h1>{toClub ? 'Entra a tu Club' : 'Consulta tus compras'}</h1>
                <p className="muted">
                  {toClub
                    ? 'Te enviamos un código de un solo uso a tu correo. Si aún no eres socio, marca «Es mi primera vez» al escribir el código.'
                    : 'Te enviamos un código de un solo uso al correo con el que compraste. No necesitas contraseña.'}
                </p>
                {step === 'email'
                  ? (
                    <form className={styles.form} noValidate onSubmit={event => void requestCode(event)}>
                      <label className="field">
                        <span>Correo electrónico</span>
                        <input value={email} onChange={event => setEmail(event.target.value)} className="input" type="email" autoComplete="email" inputMode="email" required aria-invalid={!!error} />
                      </label>
                      <button type="submit" className="btn btn-primary" disabled={busy}><Mail size={18} /> {busy ? 'Enviando…' : 'Enviar código'}</button>
                    </form>
                  )
                  : (
                    <form className={styles.form} noValidate onSubmit={event => void verify(event)}>
                      <p className="muted">Escribe el código de 6 dígitos que enviamos a <strong>{email}</strong>.</p>
                      {mode === 'mock' && devCode && <p className="notice">Simulación: tu código es <strong>{devCode}</strong>.</p>}
                      <label className="field">
                        <span>Código</span>
                        <input value={code} onChange={event => setCode(event.target.value)} className={`input ${styles.code}`} inputMode="numeric" autoComplete="one-time-code"
                          maxLength={6} required aria-invalid={!!error} />
                      </label>
                      {canRegister && (
                        <label className={styles.newMember}>
                          <input type="checkbox" checked={newMember} onChange={event => setNewMember(event.target.checked)} />
                          <span>Es mi primera vez: crear mi cuenta Club</span>
                        </label>
                      )}
                      {canRegister && newMember && (
                        <fieldset className={styles.profile}>
                          <legend>Tus datos</legend>
                          <label className="field">
                            <span>Usuario Club</span>
                            <input value={profile.username} onChange={event => setProfile({ ...profile, username: event.target.value })} className="input"
                              autoComplete="username" maxLength={100} required />
                          </label>
                          <label className="field">
                            <span>Nombre</span>
                            <input value={profile.firstName} onChange={event => setProfile({ ...profile, firstName: event.target.value })} className="input"
                              autoComplete="given-name" maxLength={100} required />
                          </label>
                          <label className="field">
                            <span>Apellidos</span>
                            <input value={profile.lastName} onChange={event => setProfile({ ...profile, lastName: event.target.value })} className="input"
                              autoComplete="family-name" maxLength={150} required />
                          </label>
                          <label className="field">
                            <span>Fecha de nacimiento</span>
                            <input type="date" value={profile.birthDate} onChange={event => setProfile({ ...profile, birthDate: event.target.value })} className="input"
                              autoComplete="bday" max={today} required />
                          </label>
                        </fieldset>
                      )}
                      <div className={styles.row}>
                        <button type="submit" className="btn btn-primary" disabled={busy || code.length !== 6}>{busy ? 'Verificando…' : newMember && canRegister ? 'Crear cuenta y entrar' : 'Entrar'}</button>
                        <button type="button" className="btn btn-ghost" onClick={() => setStep('email')}>Cambiar correo</button>
                      </div>
                    </form>
                  )}
                {error && <p className="field-error" role="alert">{error}</p>}
              </>
            )}
      </section>

      <section className={styles.purchases} aria-labelledby="mis-compras">
        <h2 id="mis-compras">Mis compras</h2>
        {!signedIn && <p className="muted">Se muestran las compras hechas desde este navegador.</p>}
        <StateView loading={purchases.isPending} error={purchases.error} empty={!purchases.data?.length} skeleton="rows"
          emptyTitle="Sin compras" emptyText="Tus boletos y pedidos aparecerán aquí." onRetry={() => void purchases.refetch()}>
          <ul className={styles.list} role="list">
            {purchases.data?.map(purchase => (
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
        </StateView>
      </section>
    </div>
  )
}
