/**
 * Promociones vigentes de la base (las da de alta gestión): las generales y las de los cines elegidos; sin cines, solo
 * las generales. Cada tarjeta tiene el ancla `promo-{id}`: con `/promociones#promo-12` (por ejemplo, el «Ver más» de un
 * banner) la página baja hasta esa tarjeta y la resalta un momento.
 */
import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { CalendarDays, CreditCard, Store, TicketPercent, UserRound } from 'lucide-react'
import StateView from '@/shared/ui/StateView'
import { usePromotions } from '@/app/queries'
import { useAppStore } from '@/app/stores/app'
import { formatDate } from '@/shared/lib/datetime'
import { cx } from '@/shared/lib/cx'
import type { Promotion } from '@/domain/models'
import styles from './PromotionsView.module.css'

/** Acento por tipo de promoción. Un tipo nuevo del catálogo usa el cian. */
const ACCENTS: Record<string, string> = { '2×1': 'cyan', Combo: 'gold', 'Precio especial': 'violet', Descuento: 'green' }
const accent = (promotion: Promotion) => ACCENTS[promotion.tag] ?? 'cyan'
/** Cifra del beneficio (2×1, 20 %) tal como viene en el texto de la promoción, si la trae («2x1» se muestra «2×1»). */
const figure = (promotion: Promotion) =>
  `${promotion.title} ${promotion.description}`.match(/\d+\s?[×xX]\s?\d+|\d+\s?%/)?.[0].replace(/\s?[xX]\s?/, '×') ?? null
/** Tiempo que la tarjeta del ancla queda resaltada. */
const HIGHLIGHT_MS = 2500

const promotionAnchor = (id: string) => `promo-${id}`

export default function PromotionsView() {
  const selectedComplexIds = useAppStore(state => state.selectedComplexIds)
  const promotions = usePromotions(selectedComplexIds)
  const { hash } = useLocation()
  const anchor = decodeURIComponent(hash.replace(/^#/, ''))
  const [highlighted, setHighlighted] = useState<string | null>(null)
  const missing = Boolean(anchor.startsWith('promo-') && promotions.data && !promotions.data.some(item => promotionAnchor(item.id) === anchor))

  // Con la lista ya cargada se baja hasta la promoción del ancla (también si solo cambia el ancla) y se resalta.
  useEffect(() => {
    if (!anchor.startsWith('promo-') || !promotions.data) return
    const card = document.getElementById(anchor)
    if (!card) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    card.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' })
    card.focus({ preventScroll: true })
    setHighlighted(anchor)
    const timer = window.setTimeout(() => setHighlighted(null), HIGHLIGHT_MS)
    return () => window.clearTimeout(timer)
  }, [anchor, promotions.data])

  return (
    <div className="container page">
      <p className="eyebrow">Promociones</p>
      <h1 className="page-title">Ahorra en tu próxima función</h1>
      <p className="page-lead">
        Consulta la vigencia y las condiciones de cada promoción.
        {!selectedComplexIds.length && ' Elige tu cine para ver también las promociones de ese cine.'}
      </p>
      {missing && <p className="notice notice-warning" role="status">Esa promoción ya no está vigente o no aplica en los cines que elegiste.</p>}
      <StateView loading={promotions.isPending} error={promotions.error} empty={!promotions.data?.length} skeleton="cards" onRetry={() => void promotions.refetch()}
        emptyTitle="Sin promociones por ahora" emptyText={selectedComplexIds.length ? 'Por ahora no hay promociones vigentes en tus cines.' : 'Elige tu cine para ver sus promociones.'}>
        <ul className={styles.grid} role="list">
          {promotions.data?.map(promotion => {
            const amount = figure(promotion)
            const id = promotionAnchor(promotion.id)
            return (
              <li key={promotion.id} id={id} tabIndex={-1} className={cx(styles.promo, styles[`accent-${accent(promotion)}`], highlighted === id && styles.highlight)}>
                <span className={styles.tag}>{promotion.tag}</span>
                <h2>{promotion.title}</h2>
                <div className={styles.benefit}>
                  {amount
                    ? <strong className={styles.figure} aria-hidden="true">{amount}</strong>
                    : <CreditCard className={styles.figureIcon} size={44} strokeWidth={1.6} aria-hidden="true" />}
                  {promotion.description && <p>{promotion.description}</p>}
                </div>
                {(promotion.requiresClubAccount || promotion.clubLevel) && (
                  <p className={styles.club}>
                    <UserRound size={15} aria-hidden="true" />
                    Exclusiva para socios Club{promotion.clubLevel && ` desde el nivel ${promotion.clubLevel}`}
                  </p>
                )}
                {promotion.requiresCode && promotion.appliesOnline && (
                  <p className={styles.club}><TicketPercent size={15} aria-hidden="true" /> Escribe tu folio al pagar, en «Agregar folios y promociones».</p>
                )}
                {promotion.conditions && <p className={styles.conditions}>{promotion.conditions}</p>}
                <p className={styles.valid}>
                  <CalendarDays size={15} aria-hidden="true" />
                  Vigente desde el {formatDate(promotion.validFrom, 'short')}{promotion.validTo ? ` hasta el ${formatDate(promotion.validTo, 'short')}` : ''}
                </p>
                <div className={styles.action}>
                  {promotion.appliesOnline
                    ? <Link to="/cartelera" className="btn btn-primary btn-block">Elegir función</Link>
                    : <p className={styles.boxOffice}><Store size={16} aria-hidden="true" /> Solo en taquilla</p>}
                </div>
              </li>
            )
          })}
        </ul>
      </StateView>
    </div>
  )
}
