/**
 * Pago de dulcería sin boletos nuevos. Es la misma pantalla que el paso «Revisa y paga» de la compra de boletos:
 * promociones arriba, datos y forma de pago (con puntos del Club), y a la derecha «Tu pedido» editable con el cine, el
 * día, los descuentos y el total; en celular, una barra fija con el total y «Pagar». Solo pide folio de boletos si el
 * cine lo exige (VIP).
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { ArrowLeft, ShoppingBag } from 'lucide-react'
import BrandMark from '@/app/layout/BrandMark'
import TicketCodeInput from './TicketCodeInput'
import EditableOrderLines from './EditableOrderLines'
import PaymentForm, { type PaymentFormHandle } from '@/features/checkout/PaymentForm'
import PromotionsPanel, { type PromotionCard } from '@/features/checkout/PromotionsPanel'
import { syncPicks } from '@/features/checkout/useCheckout'
import { useServices } from '@/app/services'
import { useClubMembership } from '@/app/queries'
import { cartStore, useCartStore } from '@/app/stores/cart'
import { useAppStore } from '@/app/stores/app'
import type { PromotionPick, Quote } from '@/domain/models'
import { formatMoney } from '@/shared/lib/money'
import { dateInZone, formatDate } from '@/shared/lib/datetime'
import { newIdempotencyKey } from '@/shared/lib/ids'
import { toApiError, type ApiError } from '@/shared/lib/errors'
import { errorMessage } from '@/shared/lib/messages'
import { serverNow } from '@/shared/lib/clock'
import { session } from '@/shared/lib/storage'
import { PENDING_TICKET_CODE_KEY } from './selection'
import ComplexName from '@/shared/ui/ComplexName'
import layout from '@/features/checkout/CheckoutView.module.css'
import summary from '@/features/checkout/OrderSummary.module.css'
import styles from './FoodCheckoutView.module.css'

export default function FoodCheckoutView() {
  const { checkout } = useServices()
  const lines = useCartStore(state => state.lines)
  const grant = useCartStore(state => state.grant)
  const complexId = useCartStore(state => state.complexId)
  const needsTicketCode = useCartStore(state => state.needsTicketCode)
  const estimateCents = useCartStore(state => state.estimateCents)
  const setGrant = useCartStore(state => state.setGrant)
  const complex = useAppStore(state => complexId ? state.complexById(complexId) : undefined)
  const email = useAppStore(state => state.session.email)
  const navigate = useNavigate()
  const club = useClubMembership()

  // Promociones, folios y tarjeta Mastercard de este pago; solo en memoria.
  const [picks, setPicks] = useState<PromotionPick[]>([])
  const [codes, setCodes] = useState<string[]>([])
  const [card, setCard] = useState<PromotionCard | null>(null)
  const [quote, setQuote] = useState<Quote | null>(null)
  const [quoteError, setQuoteError] = useState<ApiError | null>(null)
  const [quoting, setQuoting] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const form = useRef<PaymentFormHandle>(null)
  const [pendingCode] = useState(() => session.get<string | null>(PENDING_TICKET_CODE_KEY, null))
  const purchaseKey = useRef<string | null>(null)
  const latestQuote = useRef<Quote | null>(null)

  const run = useRef(0)
  const requote = useCallback(async () => {
    const cart = cartStore.getState()
    const isReady = cart.lines.length > 0 && (!cart.needsTicketCode || cart.grant !== null)
    const current = ++run.current
    if (!isReady || !cart.complexId) {
      latestQuote.current = null
      setQuote(null)
      return
    }
    setQuoting(true)
    try {
      const result = await checkout.createQuote({
        complexId: cart.complexId, holdId: null, ticketCodeGrant: cart.grant?.grant ?? null, tickets: [],
        items: cart.lines.map(({ productId, quantity, choices }) => ({ productId, quantity, choices })),
        pickup: null, promotions: picks, codes, cardToken: card?.token ?? null
      })
      if (current === run.current) {
        latestQuote.current = result
        setQuote(result)
        setQuoteError(null)
        purchaseKey.current = null
        // Una promoción que dejó de aplicar (por ejemplo, al quitar productos) se ajusta y se vuelve a cotizar.
        const synced = syncPicks(picks, result)
        if (synced !== picks) setPicks(synced)
      }
    } catch (failure) {
      if (current === run.current) {
        latestQuote.current = null
        setQuote(null)
        const apiError = toApiError(failure)
        setQuoteError(apiError)
        // Un folio que dejó de servir (cancelado, vencido) se olvida para poder escribir otro.
        if (apiError.code.startsWith('TICKET_CODE_')) cartStore.getState().setGrant(null)
      }
    } finally {
      if (current === run.current) setQuoting(false)
    }
  }, [checkout, picks, codes, card])

  // También al iniciar o cerrar sesión del Club, que cambia las promociones.
  useEffect(() => {
    void requote()
  }, [lines, grant, requote, email])

  async function pay() {
    const data = form.current?.submit()
    if (!data || !latestQuote.current || busy) return
    setBusy(true)
    setError('')
    try {
      if (latestQuote.current.expiresAt.getTime() - serverNow() < 5000) await requote()
      const current = latestQuote.current
      if (!current) return
      const key = purchaseKey.current ??= newIdempotencyKey()
      const purchase = await checkout.createPurchase({ quoteId: current.id, customer: data.customer, paymentMethod: data.method,
        points: data.points, termsAccepted: data.termsAccepted, ...(data.cardLast4 ? { cardLast4: data.cardLast4 } : {}) }, key)
        .catch(async (failure: unknown) => {
          const apiError = toApiError(failure)
          const found = apiError.status === 0 || apiError.status >= 500 ? await checkout.findPurchaseByKey(key).catch(() => null) : null
          if (found) return found
          throw apiError
        })
      cartStore.getState().clear()
      session.remove(PENDING_TICKET_CODE_KEY)
      if (purchase.payment.kind === 'redirect') window.location.assign(purchase.payment.url)
      else void navigate(`/compras/${purchase.id}?nueva=1`, { replace: true })
    } catch (failure) {
      const apiError = toApiError(failure)
      setError(errorMessage(apiError))
      if (apiError.code === 'QUOTE_EXPIRED' || apiError.code === 'OUT_OF_STOCK') await requote()
    } finally {
      setBusy(false)
    }
  }

  const count = lines.reduce((sum, line) => sum + line.quantity, 0)
  const applied = quote?.promotions.filter(item => item.status === 'applied' && item.discountCents > 0) ?? []
  const totalCents = quote?.totalCents ?? estimateCents
  const payLabel = busy ? 'Procesando…' : `Pagar ${formatMoney(totalCents)}`
  const payButton = (className: string) => (
    <button type="button" className={className} disabled={!quote || quoting || busy || Boolean(email && !club.data)} onClick={() => void pay()}>{payLabel}</button>
  )

  return (
    <div className={layout.checkout}>
      <header className={layout.top}>
        <Link to="/dulceria" className={layout.back}><ArrowLeft size={20} /> <span>Seguir comprando</span></Link>
        <Link to="/" className={layout.brand} aria-label="Inicio"><BrandMark /></Link>
      </header>

      {!lines.length
        ? (
          <div className="container page">
            <div className={`card ${layout.closed}`}>
              <h1>Tu carrito está vacío</h1>
              <p className="muted">Agrega alimentos de la dulcería para pagarlos aquí.</p>
              <Link to="/dulceria" className="btn btn-primary">Ver dulcería</Link>
            </div>
          </div>
        )
        : (
          <div className={`container ${layout.layout}`}>
            <section>
              {error && <p className={`notice notice-error ${layout.notice}`} role="alert">{error}</p>}
              {quoteError && <p className={`notice notice-error ${layout.notice}`} role="alert">{errorMessage(quoteError)}</p>}
              <div className={layout.panel}>
                <h1>Revisa y paga</h1>
                {complexId && (
                  <PromotionsPanel quote={quote} mode="food" signedIn={Boolean(email)} picks={picks} onPicks={setPicks}
                    codes={codes} onCodes={setCodes} card={card} onCard={setCard} />
                )}
                {/* Solo los cines que lo exigen (VIP) piden el folio de tus boletos. */}
                {needsTicketCode && complexId && (
                  <TicketCodeInput complexId={complexId} initial={pendingCode} grant={grant} onValidated={setGrant} />
                )}
                <PaymentForm key={email ?? 'guest'} ref={form} initialEmail={email}
                  member={email ? club.data : null} memberRequired={Boolean(email)} busy={busy}
                  promotionCardLast4={quote?.promotions.some(promo => promo.status === 'applied' && promo.requiresCard) ? quote.cardLast4 : null}
                  retryProfile={club.isError && !club.isFetching ? () => void club.refetch() : undefined}
                  points={club.data && quote ? { balanceCents: club.data.pointsBalanceCents, quote } : null} />
              </div>
            </section>

            <aside className={summary.summary} aria-labelledby="tu-pedido-dulceria">
              <h2 id="tu-pedido-dulceria" className={summary.heading}><ShoppingBag size={20} aria-hidden="true" /> Tu pedido</h2>
              <dl className={styles.place}>
                <div><dt>Recoges en</dt><dd><ComplexName complex={complex} /></dd></div>
                <div><dt>Fecha</dt><dd>Hoy, {formatDate(dateInZone(new Date(), complex?.timeZone))}</dd></div>
              </dl>
              <h3 className={styles.subhead}>Alimentos ({count})</h3>
              <EditableOrderLines lines={lines} complexId={complexId} onQuantity={(key, quantity) => cartStore.getState().setQuantity(key, quantity)}
                onReplace={(key, line) => cartStore.getState().replace(key, line)} />
              <div className={summary.totals} aria-busy={quoting}>
                {applied.length > 0 && (
                  <ul className={summary.lines} role="list">
                    {applied.map(item => (
                      <li key={item.id} className={summary.discount}>
                        <span>{item.title}{item.quantity > 1 && ` × ${item.quantity}`}</span><span>−{formatMoney(item.discountCents)}</span>
                      </li>
                    ))}
                  </ul>
                )}
                <p className={summary.total}><span>{quote ? 'Total' : 'Total estimado'}</span><strong>{formatMoney(totalCents)}</strong></p>
                {applied.length > 0 && quote && <p className={`muted ${summary.small}`}>Promociones aplicadas: ahorras {formatMoney(quote.discountCents)}.</p>}
                {!quote && !quoteError && needsTicketCode && !grant && <p className={`muted ${summary.small}`}>Valida el folio de tus boletos para ver el total.</p>}
                {quoting && <p className={`muted ${summary.small}`} role="status">Actualizando total…</p>}
              </div>
              <div className={styles.actions}>
                {payButton(`btn btn-primary btn-block ${layout.wideOnly}`)}
                <Link to="/dulceria" className="btn btn-ghost btn-block">Seguir comprando</Link>
              </div>
            </aside>

            {/* En pantallas angostas el pedido queda abajo: el pago siempre está a la mano. */}
            <div className={layout.mobileBar}>
              <p>
                <strong>{formatMoney(totalCents)}</strong>
                <small>{count} {count === 1 ? 'producto' : 'productos'} · <ComplexName complex={complex} /></small>
              </p>
              {payButton('btn btn-primary')}
            </div>
          </div>
        )}
    </div>
  )
}
