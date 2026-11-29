/**
 * Club: tarjeta digital, nivel por visitas del semestre, puntos y beneficios del socio con sesión iniciada.
 * El alta y el acceso están en Mi cuenta, porque con la API del equipo solo los socios inician sesión.
 */
import type { CSSProperties } from 'react'
import { Link } from 'react-router'
import StateView from '@/shared/ui/StateView'
import QrCode from '@/shared/ui/QrCode'
import { useClubMembership, useClubProgram } from '@/app/queries'
import { useConfig } from '@/app/services'
import { useAppStore } from '@/app/stores/app'
import { formatDate, formatDateTime } from '@/shared/lib/datetime'
import { formatPoints } from '@/shared/lib/money'
import { normalizeText } from '@/shared/lib/text'
import { cx } from '@/shared/lib/cx'
import type { ClubLevel, ClubMembership } from '@/domain/models'
import styles from './ClubView.module.css'

const STEPS = [
  { title: 'Regístrate gratis', text: 'En Mi cuenta, con tu correo: marca «Es mi primera vez» y tu tarjeta digital se activa al momento.' },
  { title: 'Compra con tu sesión', text: 'Cada compra confirmada con la sesión iniciada abona puntos según tu nivel, y cada día con función cuenta como una visita.' },
  { title: 'Usa tus puntos', text: 'Un punto vale $1. Cuando tu saldo vigente cubre el total, puedes pagar boletos o dulcería con puntos.' }
]

/** Nivel de referencia que corresponde al nombre que guarda la base (por ejemplo, «Club Cinépolis Fan» → Fan). */
export function levelCodeOf(name: string, levels: ClubLevel[]): string | null {
  const wanted = normalizeText(name)
  const matches = levels.filter(level => {
    const own = normalizeText(level.name)
    return wanted === own || wanted.endsWith(` ${own}`)
  })
  return matches.sort((a, b) => b.name.length - a.name.length)[0]?.code ?? null
}

export default function ClubView() {
  const config = useConfig()
  const email = useAppStore(state => state.session.email)
  const program = useClubProgram()
  const membership = useClubMembership()
  const member = membership.data ?? null
  const levels = program.data?.levels ?? []
  const currentCode = member ? levelCodeOf(member.levelName, levels) : null

  return (
    <div className="container page">
      <section className={styles.hero}>
        <p className="eyebrow">Club Cinépolis</p>
        <h1>{member ? `Hola, ${member.firstName}` : 'Más visitas, más beneficios'}</h1>
        <p>Tu nivel se calcula por tus visitas en el semestre. Mientras más vas al cine, más puntos y beneficios tienes.</p>
        {!email && config.features.accounts && (
          <Link to="/mi-cuenta?destino=club" className="btn btn-primary">Unirme o iniciar sesión</Link>
        )}
        {!email && !config.features.accounts && <p>El registro no está disponible por ahora.</p>}
      </section>

      <StateView loading={program.isPending || (Boolean(email) && membership.isPending)} error={program.error ?? membership.error} skeleton="block"
        onRetry={() => { void program.refetch(); void membership.refetch() }}>
        {member && <MemberPanel member={member} />}

        <section className={styles.section} aria-labelledby="niveles">
          <h2 id="niveles">Niveles y beneficios</h2>
          <ul className={styles.levels} role="list">
            {levels.map((level, index) => {
              const current = currentCode === level.code
              const next = levels[index + 1]
              return (
                <li key={level.code} className={cx(styles.level, current && styles.current)} style={{ '--n': index } as CSSProperties}>
                  {current && <span className="badge">Tu nivel</span>}
                  <h3>{level.name}</h3>
                  <p>{next ? `De ${level.minVisits} a ${next.minVisits - 1} visitas por semestre` : `${level.minVisits} visitas o más por semestre`}</p>
                  <strong>{level.pointsPercent} % de tus compras en puntos</strong>
                  <ul className={styles.benefits}>
                    {level.benefits.map(benefit => <li key={benefit}>{benefit}</li>)}
                  </ul>
                </li>
              )
            })}
          </ul>
        </section>

        <section className={styles.section} aria-labelledby="como-funciona">
          <h2 id="como-funciona">Cómo funciona</h2>
          <ol className={styles.steps}>
            {STEPS.map(step => <li key={step.title}><h3>{step.title}</h3><p>{step.text}</p></li>)}
          </ol>
        </section>
        <p className={`muted ${styles.note}`}>
          Proyecto universitario inspirado en Club Cinépolis, sin relación con la empresa. Los niveles de esta página son de referencia:
          tu nivel, visitas y puntos vienen de tu cuenta. Los precios especiales, descuentos y 2×1 del Club son informativos y todavía no se aplican al cobro.
        </p>
      </StateView>
    </div>
  )
}

function MemberPanel({ member }: { member: ClubMembership }) {
  const next = member.nextLevel
  const missing = next ? Math.max(0, next.minVisits - member.visits) : 0

  return (
    <div className={styles.member}>
      <section className={styles.card} aria-label="Tarjeta digital">
        <div>
          <p className={styles.cardBrand}>Club Cinépolis</p>
          <p className={styles.cardLevel}>{member.levelName}</p>
          <p>{member.firstName} {member.lastName}</p>
          <p className={styles.cardNumber}>{member.memberNumber.replace(/(.{4})(?=.)/g, '$1 ')}</p>
        </div>
        <div className={styles.qr}><QrCode value={`CPC1:${member.memberNumber}`} label="Código QR de tu tarjeta" /></div>
      </section>

      <section className={`card ${styles.stats}`} aria-label="Tu avance">
        <div>
          <p className="muted">Puntos disponibles{member.pointsExpireOn ? ` (vencen el ${formatDate(member.pointsExpireOn, 'short')})` : ''}</p>
          <p className={styles.big}>{formatPoints(member.pointsBalanceCents)}</p>
        </div>
        <div>
          <p className="muted">Visitas del semestre · {member.pointsPercent} % en puntos</p>
          <p className={styles.big}>{member.visits}</p>
        </div>
        {next
          ? (
            <div className={styles.progress}>
              <progress max={next.minVisits} value={Math.min(member.visits, next.minVisits)} aria-label={`Avance hacia ${next.name}`} />
              <p>{missing ? `Te ${missing === 1 ? 'falta 1 visita' : `faltan ${missing} visitas`} para ser ${next.name}.` : `Ya cumples las visitas de ${next.name}.`}</p>
            </div>
          )
          : <p className={styles.progress}>Estás en el nivel más alto.</p>}
      </section>

      <section className={`card ${styles.movements}`} aria-labelledby="movimientos">
        <h2 id="movimientos">Movimientos de puntos</h2>
        {member.movements.length
          ? (
            <ul role="list">
              {member.movements.map(item => (
                <li key={`${item.purchaseId}-${item.pointsCents}`}>
                  <Link to={`/compras/${item.purchaseId}`}>{item.description}<small>{formatDateTime(item.at)}</small></Link>
                  <strong className={item.pointsCents < 0 ? styles.spent : styles.earned}>
                    {item.pointsCents > 0 ? '+' : ''}{formatPoints(item.pointsCents)}
                  </strong>
                </li>
              ))}
            </ul>
          )
          : <p className="muted">Aún no tienes movimientos. <Link to="/cartelera">Compra tus boletos</Link> con tu sesión iniciada para sumar puntos.</p>}
      </section>
    </div>
  )
}
