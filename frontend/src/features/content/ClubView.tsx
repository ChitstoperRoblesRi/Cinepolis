/**
 * Club Cinépolis, con la información de la página pública del Club: portada para afiliarse, tutorial, niveles, reglas
 * para subir de nivel, tabla de beneficios por nivel y preguntas frecuentes. Las tarjetas y el teléfono son ilustraciones
 * propias (CSS y un QR de muestra), no imágenes de Cinépolis. Con sesión, la portada lleva a Mi cuenta.
 */
import { useState, type CSSProperties } from 'react'
import { Link } from 'react-router'
import { Check, ChevronDown, Minus } from 'lucide-react'
import StateView from '@/shared/ui/StateView'
import QrCode from '@/shared/ui/QrCode'
import ClubMark from '@/shared/ui/ClubMark'
import { useClubMembership, useClubProgram } from '@/app/queries'
import { useConfig } from '@/app/services'
import { useAppStore } from '@/app/stores/app'
import { formatPoints } from '@/shared/lib/money'
import { cx } from '@/shared/lib/cx'
import { openAccount } from '@/features/account/accountPrompt'
import { levelCodeOf, levelTone } from '@/features/account/clubLevels'
import { MemberCard } from '@/features/account/MemberSections'
import type { ClubLevel, ClubProgram } from '@/domain/models'
import styles from './ClubView.module.css'

const TUTORIAL = {
  nuevo: [
    { title: 'Toca el ícono de usuario', text: 'Arriba a la derecha, junto al carrito, y elige «Crea tu cuenta».' },
    { title: 'Confirma tu correo', text: 'Te enviamos un código de 6 dígitos. Escríbelo para continuar.' },
    { title: 'Elige tu tarjeta', text: 'Obtén tu tarjeta digital con tus datos o vincula la física que ya tienes.' },
    { title: 'Compra con tu sesión', text: 'Acumula puntos en compras participantes y suma una visita por día. Para boletos se usa la fecha de la función.' }
  ],
  socio: [
    { title: 'Toca el ícono de usuario', text: 'Y elige «Vincular cuenta» si tienes una tarjeta física.' },
    { title: 'Confirma tu correo', text: 'Escribe el código de 6 dígitos que te enviamos.' },
    { title: 'Escribe tu tarjeta', text: 'El número de 16 dígitos, tu nombre y tu fecha de nacimiento.' },
    { title: 'Listo', text: 'Conservas tu nivel, puntos y visitas, ahora con tu QR en Mi cuenta.' }
  ]
}

const visitsLabel = (level: ClubLevel, next: ClubLevel | undefined) =>
  next ? `De ${level.minVisits} a ${next.minVisits - 1} visitas al semestre` : `A partir de ${level.minVisits} visitas al semestre`

export default function ClubView() {
  const config = useConfig()
  const email = useAppStore(state => state.session.email)
  const program = useClubProgram()
  const membership = useClubMembership()
  const member = membership.data ?? null
  const levels = program.data?.levels ?? []
  const currentCode = member ? levelCodeOf(member.levelName, levels) : null
  const [tutorial, setTutorial] = useState<'nuevo' | 'socio'>('nuevo')

  return (
    <div className="container page">
      <p className="eyebrow">Club Cinépolis</p>
      <section className={styles.hero} aria-labelledby="club-titulo">
        <div className={styles.heroCopy}>
          <ClubMark size="medium" className={styles.heroMark} />
          {member
            ? (
              <>
                <h1 id="club-titulo" className="page-title">Hola, {member.firstName}</h1>
                <p className="page-lead">Eres socio <strong>{member.levelName}</strong> con <strong>{formatPoints(member.pointsBalanceCents)} puntos</strong>. Es el club de todos.</p>
                <Link to="/mi-cuenta/club" className="btn btn-primary">Ver mi tarjeta y puntos</Link>
              </>
            )
            : (
              <>
                <h1 id="club-titulo" className="page-title">Es el club de todos</h1>
                <p className="page-lead">Afíliate gratis y empieza a disfrutar beneficios exclusivos. ¡Ahorra hasta un 40 %!</p>
                {config.features.accounts
                  ? (
                    <div className={styles.heroActions}>
                      <button type="button" className="btn btn-primary" onClick={() => openAccount('register')}>Crea una cuenta</button>
                      <p className={styles.heroSmall}>¿Ya eres socio? <button type="button" className={styles.heroLink} onClick={() => openAccount('login')}>Encuentra tu cuenta.</button></p>
                    </div>
                  )
                  : <p className={styles.heroSmall}>El registro no está disponible por ahora.</p>}
              </>
            )}
        </div>
        <div className={styles.heroCard} aria-hidden="true">
          {member ? <MemberCard member={member} /> : <SampleCard level="Fanático" tone="fanatico" />}
        </div>
      </section>

      <StateView loading={program.isPending || (Boolean(email) && membership.isPending)} error={program.error ?? membership.error} skeleton="block"
          onRetry={() => { void program.refetch(); void membership.refetch() }}>
          {program.data && (
            <>
              <section className={styles.section} aria-labelledby="tutorial">
                <h2 id="tutorial">Checa el tutorial aquí</h2>
                <div className="chip-row" role="group" aria-label="Tutorial">
                  <button type="button" className="chip" aria-pressed={tutorial === 'nuevo'} onClick={() => setTutorial('nuevo')}>Soy socio nuevo</button>
                  <button type="button" className="chip" aria-pressed={tutorial === 'socio'} onClick={() => setTutorial('socio')}>Ya soy socio</button>
                </div>
                <ol className={styles.steps}>
                  {TUTORIAL[tutorial].map(step => <li key={step.title}><h3>{step.title}</h3><p>{step.text}</p></li>)}
                </ol>
              </section>

              <section className={styles.section} aria-labelledby="niveles">
                <h2 id="niveles">Niveles Club Cinépolis</h2>
                <div className={styles.levelsBox}>
                  <ul className={styles.levels} role="list">
                    {levels.map((level, index) => (
                      <LevelCard key={level.code} level={level} next={levels[index + 1]} current={currentCode === level.code} index={index} />
                    ))}
                  </ul>
                  <p className={styles.points}>*1 punto = $1 peso</p>
                </div>
              </section>

              <section className={cx(styles.section, styles.rules)} aria-labelledby="reglas">
                <h2 id="reglas">¡Ahora puedes disfrutar antes tus beneficios!</h2>
                {program.data.levelRules.map(rule => <p key={rule}>{rule}</p>)}
              </section>

              <section className={styles.section} aria-label="Beneficios por nivel" id="beneficios">
                <PerksTable levels={levels} perks={program.data.perks} />
              </section>

              <section className={styles.section} aria-labelledby="preguntas">
                <h2 id="preguntas">Preguntas frecuentes</h2>
                <div className={styles.faq}>
                  {program.data.faq.map(item => (
                    <details key={item.question}>
                      <summary>{item.question} <ChevronDown size={18} aria-hidden="true" /></summary>
                      <p>{item.answer}</p>
                    </details>
                  ))}
                </div>
                <p className={styles.terms}><Link to="/legal/terminos">Consulta Términos y Condiciones</Link></p>
              </section>
            </>
          )}
          <p className={`muted ${styles.note}`}>
            Proyecto universitario inspirado en Club Cinépolis, sin relación con la empresa. Tu nivel, visitas y puntos vienen de tu cuenta;
            los precios especiales, descuentos y 2×1 del Club son informativos y todavía no se aplican al cobro.
          </p>
      </StateView>
    </div>
  )
}

function SampleCard({ level, tone }: { level: string; tone: 'fan' | 'fanatico' | 'super' }) {
  return (
    <div className={cx(styles.sample, styles[tone])}>
      <ClubMark size="small" className={styles.sampleMark} />
      <strong>{level}</strong>
      <div className={styles.sampleQr}><QrCode value={`CLUB-MUESTRA-${tone}`} label={`Código QR de muestra del nivel ${level}`} /></div>
    </div>
  )
}

function LevelCard({ level, next, current, index }: { level: ClubLevel; next: ClubLevel | undefined; current: boolean; index: number }) {
  return (
    <li className={cx(styles.level, current && styles.current)} style={{ '--n': index } as CSSProperties}>
      {current && <span className={styles.badge}>Tu nivel</span>}
      <SampleCard level={level.name} tone={levelTone(level.name)} />
      <h3 className="visually-hidden">{level.name}</h3>
      <p className={styles.visits}>{visitsLabel(level, next)}</p>
      <ul className={styles.benefits}>
        {level.benefits.map(benefit => <li key={benefit}>{benefit}</li>)}
      </ul>
    </li>
  )
}

function PerksTable({ levels, perks }: { levels: ClubLevel[]; perks: ClubProgram['perks'] }) {
  return (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <caption className="visually-hidden">Beneficios por nivel</caption>
        {perks.map((group, groupIndex) => (
          <tbody key={group.title}>
            <tr className={cx(styles.groupRow, groupIndex === 0 && styles.firstGroup)}>
              <th scope="col">{group.title}</th>
              {levels.map((level, index) => (
                <th key={level.code} scope="col">
                  {groupIndex === 0
                    ? <><span className={styles.levelName}>{level.name}</span><small>{visitsLabel(level, levels[index + 1])}</small></>
                    : <span className="visually-hidden">{level.name}</span>}
                </th>
              ))}
            </tr>
            {group.rows.map(row => (
              <tr key={row.title}>
                <th scope="row"><strong>{row.title}</strong><small>{row.text}</small></th>
                {row.values.map((value, index) => (
                  <td key={levels[index]?.code ?? index}>
                    {value === true
                      ? <span className={styles.yes}><Check size={16} aria-hidden="true" /><span className="visually-hidden">Incluido</span></span>
                      : value === false
                        ? <span className={styles.no}><Minus size={14} aria-hidden="true" /><span className="visually-hidden">No incluido</span></span>
                        : <strong className={styles.value}>{value}</strong>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  )
}
