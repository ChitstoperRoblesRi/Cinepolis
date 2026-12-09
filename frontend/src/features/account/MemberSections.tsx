/**
 * Secciones de la página del socio. La API devuelve el perfil, nivel, puntos, visitas y compras.
 * `memberData` guarda favoritos, tarjetas, ajustes y los datos de registro para perfiles antiguos.
 */
import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { CreditCard, Heart, History, MapPin, Plus, Popcorn, Ticket, Trash2 } from 'lucide-react'
import QrCode from '@/shared/ui/QrCode'
import ClubMark from '@/shared/ui/ClubMark'
import StateView from '@/shared/ui/StateView'
import { useClubMemberBenefits, useClubMembership, useMyPurchases } from '@/app/queries'
import { appStore, useAppStore } from '@/app/stores/app'
import { confirmAction, toast } from '@/shared/feedback'
import { formatDate, formatDateTime } from '@/shared/lib/datetime'
import { formatPoints } from '@/shared/lib/money'
import { newIdempotencyKey } from '@/shared/lib/ids'
import { cx } from '@/shared/lib/cx'
import type { ClubMembership } from '@/domain/models'
import PurchaseList, { isActivePurchase } from './PurchaseList'
import { levelTone, visitProgress } from './clubLevels'
import { cardBrand, clearMemberData, updateMemberData, useMemberData } from './memberData'
import styles from './MemberSections.module.css'

function useMember(): { member: ClubMembership; email: string } {
  const membership = useClubMembership()
  const email = useAppStore(state => state.session.email ?? '')
  // `AccountView` solo dibuja las secciones cuando la membresía ya cargó.
  return { member: membership.data!, email }
}

function Section({ title, lead, children }: { title: string; lead?: string; children: ReactNode }) {
  return (
    <section className={styles.section} aria-labelledby="seccion-cuenta">
      <h2 id="seccion-cuenta">{title}</h2>
      {lead && <p className="muted">{lead}</p>}
      {children}
    </section>
  )
}

function Tabs<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; label: string }[]; onChange: (id: T) => void; label: string }) {
  return (
    <div className={styles.tabs} role="group" aria-label={label}>
      {options.map(option => (
        <button key={option.id} type="button" className={cx(styles.tab, value === option.id && styles.tabOn)} aria-pressed={value === option.id}
          onClick={() => onChange(option.id)}>{option.label}</button>
      ))}
    </div>
  )
}

/* Información personal */

export function PersonalSection() {
  const { member, email } = useMember()
  const { extras } = useMemberData(email)
  const rows: [string, string | null][] = [
    ['Nombre', member.firstName], ['Apellido(s)', member.lastName], ['Correo electrónico', member.email || email],
    ['Usuario Club', member.username], ['Número de tarjeta', member.memberNumber.replace(/(.{4})(?=.)/g, '$1 ')],
    ['Género', member.gender ?? extras.gender], ['Código postal', member.postalCode ?? extras.postalCode], ['Celular', member.phone ?? extras.phone]
  ]
  return (
    <Section title="Información personal" lead="Tus datos de socio. Para corregirlos, escríbenos desde Ayuda.">
      <dl className={styles.data}>
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value || <span className="muted">Sin registrar</span>}</dd>
          </div>
        ))}
      </dl>
    </Section>
  )
}

/* Club Cinépolis */

export function ClubSection() {
  const { member } = useMember()
  const { data: benefits } = useClubMemberBenefits()
  const [history, setHistory] = useState(false)
  const progress = visitProgress(member)
  return (
    <Section title="Club Cinépolis">
      <div className={styles.clubGrid}>
        <MemberCard member={member} />
        <div className={styles.stats}>
          <div>
            <p className="muted">Saldo</p>
            <p className={styles.big}>{formatPoints(member.pointsBalanceCents)} <small>puntos</small></p>
            <p className={styles.small}>1 punto = $1{member.pointsExpireOn ? ` · vencen el ${formatDate(member.pointsExpireOn, 'short')}` : ''}</p>
          </div>
          <div>
            <p className="muted">Visitas del semestre · {member.pointsPercent} % en puntos</p>
            <div className={styles.bar} role="progressbar" aria-valuemin={0} aria-valuemax={progress.goal} aria-valuenow={progress.value}
              aria-label={`Visitas del semestre: ${member.visits} de ${progress.goal}`}>
              <span style={{ width: `${(progress.value / progress.goal) * 100}%` }} />
            </div>
            <p className={styles.small}><strong>{member.visits}</strong> de {progress.goal} · {progress.text}</p>
          </div>
          <button type="button" className="btn btn-secondary" aria-expanded={history} onClick={() => setHistory(!history)}>
            <History size={18} /> {history ? 'Ocultar movimientos' : 'Ver historial de movimientos'}
          </button>
        </div>
      </div>
      {history && (
        <div className={styles.movements}>
          <h3>Historial de movimientos</h3>
          {member.movements.length
            ? (
              <ul role="list">
                {member.movements.map(item => (
                  <li key={`${item.purchaseId}-${item.pointsCents}`}>
                    <Link to={`/compras/${item.purchaseId}`}>{item.description}<small>{formatDateTime(item.at)}</small></Link>
                    <strong className={item.pointsCents < 0 ? styles.spent : styles.earned}>{item.pointsCents > 0 ? '+' : ''}{formatPoints(item.pointsCents)}</strong>
                  </li>
                ))}
              </ul>
            )
            : <p className="muted">Aún no tienes movimientos. <Link to="/cartelera">Compra tus boletos</Link> con tu sesión iniciada para sumar puntos.</p>}
        </div>
      )}
      {!!benefits?.length && (
        <section aria-labelledby="beneficios-socio" className={styles.benefits}>
          <h3 id="beneficios-socio">Beneficios de tu cuenta</h3>
          <ul role="list">
            {benefits.map(benefit => (
              <li key={benefit.code}>
                <h4>{benefit.name}</h4>
                <p className="muted">{benefit.conditions}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Section>
  )
}

export function MemberCard({ member }: { member: ClubMembership }) {
  return (
    <div className={cx(styles.card, styles[levelTone(member.levelName)])} aria-label="Tu tarjeta Club digital" role="group">
      <ClubMark size="small" className={styles.cardMark} />
      <p className={styles.cardLevel}>{member.levelName}</p>
      <div className={styles.qr}><QrCode value={`CPC1:${member.memberNumber}`} label="Código QR de tu tarjeta Club" /></div>
      <p className={styles.cardName}>{member.firstName} {member.lastName}</p>
      <p className={styles.cardNumber}>{member.memberNumber.replace(/(.{4})(?=.)/g, '$1 ')}</p>
    </div>
  )
}

/* Mis compras */

export function PurchasesSection() {
  const purchases = useMyPurchases()
  const [tab, setTab] = useState<'activas' | 'pasadas'>('activas')
  const now = Date.now()
  const list = (purchases.data ?? []).filter(purchase => isActivePurchase(purchase, now) === (tab === 'activas'))
  return (
    <Section title="Mis compras">
      <Tabs label="Compras" value={tab} onChange={setTab} options={[{ id: 'activas', label: 'Compras activas' }, { id: 'pasadas', label: 'Compras pasadas' }]} />
      <StateView loading={purchases.isPending} error={purchases.error} empty={!list.length} skeleton="rows" onRetry={() => void purchases.refetch()}
        emptyTitle={tab === 'activas' ? 'No tienes compras activas' : 'Aún no tienes compras pasadas'}
        emptyText={tab === 'activas' ? 'Tus boletos para próximas funciones aparecerán aquí.' : 'Aquí verás las funciones a las que ya fuiste.'}>
        <PurchaseList purchases={list} />
      </StateView>
    </Section>
  )
}

/* Favoritos */

export function FavoritesSection() {
  const { email } = useMember()
  const data = useMemberData(email)
  const navigate = useNavigate()
  const [tab, setTab] = useState<'cines' | 'alimentos'>('cines')

  function seeComplex(id: string) {
    appStore.getState().selectComplexes([id])
    void navigate('/cartelera')
  }
  function order(productId: string, complexId: string | null) {
    if (complexId && appStore.getState().complexById(complexId)) appStore.getState().selectComplexes([complexId])
    void navigate(`/dulceria?producto=${encodeURIComponent(productId)}`)
  }
  const removeComplex = (id: string) => updateMemberData(email, current => ({ favoriteComplexes: current.favoriteComplexes.filter(item => item.id !== id) }))
  const removeProduct = (id: string) => updateMemberData(email, current => ({ favoriteProducts: current.favoriteProducts.filter(item => item.id !== id) }))

  return (
    <Section title="Favoritos" lead="Guarda cines y alimentos con el corazón para encontrarlos rápido.">
      <Tabs label="Favoritos" value={tab} onChange={setTab}
        options={[{ id: 'cines', label: `Cines (${data.favoriteComplexes.length})` }, { id: 'alimentos', label: `Alimentos (${data.favoriteProducts.length})` }]} />
      {tab === 'cines'
        ? data.favoriteComplexes.length
          ? (
            <ul className={styles.rows} role="list">
              {data.favoriteComplexes.map(item => (
                <li key={item.id}>
                  <MapPin size={20} aria-hidden="true" className={styles.rowIcon} />
                  <strong>{item.name}</strong>
                  <button type="button" className="btn btn-small btn-secondary" onClick={() => seeComplex(item.id)}>Ver cartelera</button>
                  <button type="button" className={styles.remove} aria-label={`Quitar ${item.name} de favoritos`} onClick={() => removeComplex(item.id)}><Heart size={18} fill="currentColor" /></button>
                </li>
              ))}
            </ul>
          )
          : <Empty icon={<MapPin size={30} />} text="Aún no tienes cines favoritos. Toca el corazón al elegir tu cine." />
        : data.favoriteProducts.length
          ? (
            <ul className={styles.rows} role="list">
              {data.favoriteProducts.map(item => (
                <li key={item.id}>
                  {item.imageUrl ? <img src={item.imageUrl} alt="" className={styles.thumb} /> : <Popcorn size={20} aria-hidden="true" className={styles.rowIcon} />}
                  <strong>{item.name}</strong>
                  <button type="button" className="btn btn-small btn-secondary" onClick={() => order(item.id, item.complexId)}>Pedir</button>
                  <button type="button" className={styles.remove} aria-label={`Quitar ${item.name} de favoritos`} onClick={() => removeProduct(item.id)}><Heart size={18} fill="currentColor" /></button>
                </li>
              ))}
            </ul>
          )
          : <Empty icon={<Popcorn size={30} />} text="Aún no tienes alimentos favoritos. Toca el corazón en la Dulcería." />}
    </Section>
  )
}

function Empty({ icon, text }: { icon: ReactNode; text: string }) {
  return <div className={styles.empty}><span aria-hidden="true">{icon}</span><p>{text}</p></div>
}

/* Métodos de pago */

export function PaymentSection() {
  const { email } = useMember()
  const { cards } = useMemberData(email)
  const [tab, setTab] = useState<'tarjetas' | 'pase'>('tarjetas')
  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState({ alias: '', number: '', expires: '' })
  const [error, setError] = useState('')

  function save(event: FormEvent) {
    event.preventDefault()
    const digits = form.number.replace(/\D/g, '')
    if (!/^\d{13,19}$/.test(digits)) { setError('Escribe el número de la tarjeta (13 a 19 dígitos).'); return }
    const match = form.expires.match(/^(\d{2})\s*\/\s*(\d{2})$/)
    if (!match || Number(match[1]) < 1 || Number(match[1]) > 12) { setError('Escribe el vencimiento como MM/AA.'); return }
    // Solo se guardan alias, marca, últimos 4 dígitos y vencimiento; el número completo se descarta aquí.
    const card = { id: newIdempotencyKey(), alias: form.alias.trim() || cardBrand(digits), brand: cardBrand(digits), last4: digits.slice(-4), expires: `${match[1]}/${match[2]}` }
    updateMemberData(email, current => ({ cards: [...current.cards, card] }))
    setForm({ alias: '', number: '', expires: '' })
    setError('')
    setAdding(false)
    toast('Tarjeta guardada.')
  }
  async function remove(id: string, label: string) {
    if (!await confirmAction({ title: 'Quitar tarjeta', text: `¿Quitar ${label} de tus métodos de pago?`, confirmLabel: 'Quitar', danger: true })) return
    updateMemberData(email, current => ({ cards: current.cards.filter(card => card.id !== id) }))
  }

  return (
    <Section title="Métodos de pago">
      <Tabs label="Métodos de pago" value={tab} onChange={setTab} options={[{ id: 'tarjetas', label: 'Tarjetas' }, { id: 'pase', label: 'Pase anual' }]} />
      {tab === 'tarjetas'
        ? (
          <>
            {cards.length > 0 && (
              <ul className={styles.rows} role="list">
                {cards.map(card => (
                  <li key={card.id}>
                    <CreditCard size={20} aria-hidden="true" className={styles.rowIcon} />
                    <span className={styles.cardRow}><strong>{card.alias}</strong><small>{card.brand} •••• {card.last4} · vence {card.expires}</small></span>
                    <button type="button" className={styles.remove} aria-label={`Quitar ${card.alias}`} onClick={() => void remove(card.id, card.alias)}><Trash2 size={18} /></button>
                  </li>
                ))}
              </ul>
            )}
            {!cards.length && !adding && <Empty icon={<CreditCard size={30} />} text="No tienes tarjetas guardadas." />}
            {adding
              ? (
                <form className={styles.form} noValidate onSubmit={save}>
                  <label className="field"><span>Alias (opcional)</span><input className="input" value={form.alias} maxLength={40} onChange={event => setForm({ ...form, alias: event.target.value })} placeholder="Mi tarjeta" /></label>
                  <label className="field"><span>Número de tarjeta</span><input className="input" value={form.number} inputMode="numeric" autoComplete="cc-number" maxLength={23} onChange={event => setForm({ ...form, number: event.target.value })} /></label>
                  <label className="field"><span>Vencimiento (MM/AA)</span><input className="input" value={form.expires} inputMode="numeric" autoComplete="cc-exp" maxLength={7} placeholder="MM/AA" onChange={event => setForm({ ...form, expires: event.target.value })} /></label>
                  {error && <p className="field-error" role="alert">{error}</p>}
                  <p className={`muted ${styles.small}`}>Solo guardamos el alias, la marca, los últimos 4 dígitos y el vencimiento en este dispositivo. Nunca el número completo ni el código de seguridad.</p>
                  <div className={styles.actions}>
                    <button type="submit" className="btn btn-primary">Guardar tarjeta</button>
                    <button type="button" className="btn btn-ghost" onClick={() => { setAdding(false); setError('') }}>Cancelar</button>
                  </div>
                </form>
              )
              : <button type="button" className="btn btn-secondary" onClick={() => setAdding(true)}><Plus size={18} /> Agregar tarjeta</button>}
          </>
        )
        : (
          <div className={styles.pass}>
            <Ticket size={34} aria-hidden="true" />
            <div>
              <h3>No tienes un pase anual</h3>
              <p className="muted">El pase anual te da entradas durante todo el año en los formatos y cines participantes. Cuando tengas uno, aparecerá aquí para usarlo al pagar.</p>
            </div>
          </div>
        )}
    </Section>
  )
}

/* Ajustes */

export function SettingsSection() {
  const { email } = useMember()
  const { settings } = useMemberData(email)
  const complexes = useAppStore(state => state.complexes)
  const signedInEmail = email
  const set = (change: Partial<typeof settings>) => updateMemberData(email, current => ({ settings: { ...current.settings, ...change } }))

  async function clear() {
    const ok = await confirmAction({
      title: 'Borrar datos de este dispositivo',
      text: 'Se borrarán tus favoritos, tarjetas guardadas y ajustes de este navegador. Tu cuenta Club, puntos y compras no cambian.',
      confirmLabel: 'Borrar', danger: true
    })
    if (!ok) return
    clearMemberData(signedInEmail)
    toast('Datos de este dispositivo borrados.', 'info')
  }

  return (
    <Section title="Ajustes">
      <div className={styles.form}>
        <label className="field">
          <span>Cine preferido</span>
          <select className="input" value={settings.preferredComplexId ?? ''} onChange={event => {
            const id = event.target.value || null
            set({ preferredComplexId: id })
            if (id) appStore.getState().selectComplexes([id])
          }}>
            <option value="">Sin cine preferido</option>
            {complexes.map(complex => <option key={complex.id} value={complex.id}>{complex.name} · {complex.city}</option>)}
          </select>
        </label>
        <p className={`muted ${styles.small}`}>Al elegirlo, la cartelera y la dulcería se muestran con ese cine.</p>
        <label className={styles.switch}>
          <input type="checkbox" checked={settings.promoEmails} onChange={event => set({ promoEmails: event.target.checked })} />
          <span><strong>Promociones por correo</strong><small>Retos, preventas y beneficios del Club.</small></span>
        </label>
        <label className={styles.switch}>
          <input type="checkbox" checked={settings.reminders} onChange={event => set({ reminders: event.target.checked })} />
          <span><strong>Recordatorios de función</strong><small>Un aviso antes de que empiece tu película.</small></span>
        </label>
        <hr className={styles.rule} />
        <button type="button" className="btn btn-ghost" onClick={() => void clear()}><Trash2 size={18} /> Borrar datos de este dispositivo</button>
      </div>
    </Section>
  )
}
