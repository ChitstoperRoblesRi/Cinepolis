import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Check, Radio, WifiOff } from 'lucide-react'
import BrandMark from '@/app/layout/BrandMark'
import SeatMap from '@/features/seats/SeatMap'
import { useSeatMap } from '@/features/seats/useSeatMap'
import FoodCatalog from '@/features/food/FoodCatalog'
import OrderSummary from './OrderSummary'
import PaymentForm, { type PaymentFormHandle } from './PaymentForm'
import TicketTypePicker from './TicketTypePicker'
import PromoCodeField from './PromoCodeField'
import { promotionApplies } from './promotions'
import ShowtimeTabs from './ShowtimeTabs'
import { STEPS, seedCheckout, useCheckout, type Step } from './useCheckout'
import { activeOrderStore, clearActiveOrder, currentOrder, keepItemsInCart } from './activeOrder'
import { FOOD_SAME_DAY_NOTICE, sellsFoodFor } from './sameDay'
import { confirmOpenScreening, needsOpenConfirm } from './orderGuard'
import BaseSelect from '@/shared/ui/BaseSelect'
import StateView from '@/shared/ui/StateView'
import { useClubMembership, usePromotions, useScreening, useScreenings } from '@/app/queries'
import { useServices } from '@/app/services'
import { appStore, useAppStore } from '@/app/stores/app'
import { confirmAction, toast } from '@/shared/feedback'
import { formatMoney } from '@/shared/lib/money'
import { formatTime } from '@/shared/lib/datetime'
import { errorMessage } from '@/shared/lib/messages'
import { cx } from '@/shared/lib/cx'
import type { Screening, SeatCell } from '@/domain/models'
import { cartStore, replaceLine, type CartLine } from '@/app/stores/cart'
import styles from './CheckoutView.module.css'

const CHANNEL_TEXT = {
  connected: 'Disponibilidad en tiempo real',
  connecting: 'Conectando…',
  reconnecting: 'Reconectando. Los asientos se actualizarán al volver la conexión.',
  disconnected: 'Sin tiempo real: la disponibilidad se revisa periódicamente.'
}


const NO_COMPLEXES: string[] = []

export default function CheckoutView() {
  const { screeningId = '' } = useParams()
  const navigate = useNavigate()
  const [query] = useSearchParams()
  // El carrito manda aquí para editar los asientos: `?paso=asientos`.
  const startStep: Step | undefined = query.get('paso') === 'asientos' ? 'seats' : undefined
  const max = useAppStore(state => state.limits.maxSeatsPerPurchase)
  const email = useAppStore(state => state.session.email)
  const { catalog, checkout: checkoutPort } = useServices()

  const screening = useScreening(screeningId)
  const movieId = screening.data?.movieId
  const movie = useQuery({
    queryKey: ['movie-by-id', movieId],
    queryFn: ({ signal }) => catalog.getMovie(movieId!, signal),
    enabled: Boolean(movieId)
  })
  const prices = useQuery({
    queryKey: ['ticket-prices', screeningId],
    queryFn: ({ signal }) => checkoutPort.getTicketPrices(screeningId, signal)
  })
  const club = useClubMembership()
  const complexId = screening.data?.complexId ?? null
  // Las promociones del cine de la función (las generales y las de ese cine).
  const promotions = usePromotions(complexId ? [complexId] : NO_COMPLEXES)
  const [foodCategory, setFoodCategory] = useState('todas')

  const checkout = useCheckout(screeningId, complexId)
  const { state, set, restore, toggleSeat, releaseParked, removeSeat, confirmSeats, goTo, pay, release } = checkout
  const seatMap = useSeatMap(screeningId, screening.data?.layout ?? null)

  const selectedSet = useMemo(() => new Set(state.selected), [state.selected])
  // Asientos apartados por este cliente: los desmarcados se ven libres para él y se pueden volver a elegir.
  const mineSet = useMemo(() => new Set(state.hold?.seatIds ?? []), [state.hold])

  // Los asientos desmarcados se liberan al salir de la pestaña o de la página de compra.
  useEffect(() => {
    const onVisibility = () => { if (document.visibilityState === 'hidden') void releaseParked() }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      void releaseParked()
    }
  }, [releaseParked])
  // Los alimentos solo se venden para funciones de hoy: para otro día se omite el paso «Alimentos».
  const stepTimeZone = useAppStore(app => screening.data ? app.complexById(screening.data.complexId)?.timeZone : undefined)
  const foodAllowed = !screening.data || sellsFoodFor(screening.data, stepTimeZone)
  const steps = foodAllowed ? STEPS : STEPS.filter(step => step.id !== 'food')
  const stepIndex = steps.findIndex(step => step.id === state.step)
  const paymentForm = useRef<PaymentFormHandle>(null)

  /**
   * Solo hay una compra de boletos en curso. Si el carrito ya tiene boletos de otra función,
   * se pregunta antes de liberarlos; los alimentos pasan a esta función si es del mismo cine.
   */
  async function prepare(): Promise<boolean> {
    // Al navegar dentro del sitio esto ya se preguntó antes de salir de la página (`App`);
    // aquí solo queda el caso de abrir la dirección directamente o recargar.
    if (!needsOpenConfirm(screeningId)) return true
    const other = currentOrder()
    const ok = await confirmOpenScreening(screeningId, { checkout: checkoutPort, catalog })
    if (!ok) void navigate(other && other.screeningId !== screeningId ? `/compra/${other.screeningId}` : '/cartelera', { replace: true })
    return ok
  }

  // Una sola preparación aunque StrictMode monte dos veces; la compra se recupera una vez por pantalla.
  const prepared = useRef<Promise<boolean> | null>(null)
  useEffect(() => {
    let active = true
    prepared.current ??= prepare()
    void prepared.current.then(async proceed => {
      if (!active || !proceed) return
      const paidId = await restore(startStep)
      if (active && paidId) void navigate(`/compras/${paidId}`, { replace: true })
    })
    return () => { active = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /** Solo las promociones que pueden aplicar al día, formato y horario de esta función. */
  const timeZone = useAppStore(app => screening.data ? app.complexById(screening.data.complexId)?.timeZone : undefined)
  const eligiblePromotions = useMemo(() => {
    const current = screening.data
    if (!current) return []
    return (promotions.data ?? []).filter(item => promotionApplies(item, current, timeZone))
  }, [screening.data, promotions.data, timeZone])
  const promotionOptions = [
    { value: '', label: 'Sin promoción' },
    ...eligiblePromotions.map(item => ({ value: item.id, label: item.title, hint: item.description }))
  ]
  // Una promoción recuperada de la sesión que ya no se ofrece no debe quedar elegida sin verse.
  const hasScreening = Boolean(screening.data)
  const hasPromotions = Boolean(promotions.data)
  useEffect(() => {
    if (!hasScreening || !hasPromotions || !state.promotionId) return
    if (!eligiblePromotions.some(item => item.id === state.promotionId)) set({ promotionId: null })
  }, [eligiblePromotions, hasScreening, hasPromotions, state.promotionId, state.restored, set])

  const layout = seatMap.layout.data
  const seatLabel = (id: string) => layout?.rows.flatMap(row => row.cells).find(cell => cell?.id === id)?.label ?? id

  // Si alguien más aparta un asiento que aquí solo estaba marcado, se quita de la selección y se avisa.
  const snapshot = seatMap.snapshot
  useEffect(() => {
    const current = checkout.store.getState()
    // Mientras se confirma, el evento puede llegar antes que la respuesta del propio apartado.
    if (!snapshot || current.step !== 'seats' || current.busy || current.syncing) return
    const mine = new Set(current.hold?.seatIds ?? [])
    const lost = current.selected.filter(id => !mine.has(id) && (snapshot.seats[id] ?? 'available') !== 'available')
    if (!lost.length) return
    const label = (id: string) => layout?.rows.flatMap(row => row.cells).find(cell => cell?.id === id)?.label ?? id
    set({
      selected: current.selected.filter(id => !lost.includes(id)),
      error: lost.length === 1
        ? `Otra persona acaba de apartar el asiento ${label(lost[0]!)}. Elige otro lugar.`
        : `Otra persona acaba de apartar los asientos ${lost.map(label).join(', ')}. Elige otros lugares.`
    })
  }, [snapshot, state.syncing, layout, checkout.store, set])

  // Una compra recuperada de otro día no puede quedarse en «Alimentos» ni llevar alimentos: pasan al carrito de dulcería.
  useEffect(() => {
    if (foodAllowed || !state.restored || !complexId) return
    const current = checkout.store.getState()
    if (current.items.length) {
      keepItemsInCart(complexId, current.items)
      set({ items: [] })
      toast('Los alimentos solo se venden para funciones de hoy: los dejamos en tu carrito de dulcería.', 'info')
    }
    if (current.step === 'food') goTo('payment')
  }, [foodAllowed, state.restored, complexId, checkout.store, set, goTo])

  /*
   * El mapa se vuelve a leer del servidor solo al confirmar: al pasar de asientos a boletos (se confirmó la selección)
   * y al salir de boletos (se confirmó el tipo de boleto). Mientras el cliente elige, el mapa solo cambia con los avisos
   * del hub, como en cinepolis.com.
   */
  const refreshSeats = seatMap.refresh
  const lastStep = useRef(state.step)
  useEffect(() => {
    const confirmed = (lastStep.current === 'seats' && state.step === 'tickets') || (lastStep.current === 'tickets' && state.step !== 'seats')
    if (confirmed) void refreshSeats()
    lastStep.current = state.step
  }, [state.step, refreshSeats])

  function onSeat(seat: SeatCell) {
    toggleSeat(seat.id, max)
  }

  function addItem(line: Omit<CartLine, 'key'>) {
    const key = `${line.productId}|${JSON.stringify(line.choices)}`
    const items = checkout.store.getState().items
    const existing = items.find(item => item.key === key)
    set({
      items: existing
        ? items.map(item => item.key === key ? { ...item, quantity: Math.min(10, item.quantity + line.quantity) } : item)
        : [...items, { ...line, key }]
    })
    toast(`${line.name} agregado a tu compra.`)
  }
  function setItemQuantity(key: string, quantity: number) {
    const items = checkout.store.getState().items
    set({ items: quantity <= 0 ? items.filter(item => item.key !== key) : items.map(item => item.key === key ? { ...item, quantity } : item) })
  }

  function leaveTo(path: string, replace = false, state?: unknown) {
    void navigate(path, { replace, state })
  }

  async function next() {
    if (state.step === 'seats') return confirmSeats(seatMap.refresh)
    if (state.step === 'tickets') return goTo(foodAllowed ? 'food' : 'payment')
    if (state.step === 'food') return goTo('payment')
    const data = paymentForm.current?.submit()
    if (!data) return
    const purchaseId = await pay(data.customer, data.method, data.points, data.termsAccepted)
    if (purchaseId) leaveTo(`/compras/${purchaseId}?nueva=1`, true)
  }

  const shownIds = state.hold && state.step !== 'seats' ? state.hold.seatIds : state.selected
  const mobileTotal = state.step !== 'seats' && state.quote ? formatMoney(state.quote.totalCents) : `${state.selected.length} de ${max}`
  const mobileDetail = !shownIds.length
    ? 'Ningún asiento elegido'
    : state.step === 'seats' ? shownIds.map(seatLabel).join(', ') : `Total · ${shownIds.map(seatLabel).join(', ')}`

  function back(step: Step) {
    if (steps.findIndex(item => item.id === step) < stepIndex) goTo(step)
  }

  const nextLabel = state.step === 'seats'
    ? state.selected.length ? `Confirmar ${state.selected.length} ${state.selected.length === 1 ? 'asiento' : 'asientos'}` : 'Elige tus asientos'
    : state.step === 'tickets'
      ? foodAllowed ? 'Continuar a alimentos' : 'Continuar al pago'
      : state.step === 'food'
        ? state.items.length ? 'Continuar al pago' : 'Omitir alimentos'
        : state.quote ? `Pagar ${formatMoney(state.quote.totalCents)}` : 'Pagar'
  const nextDisabled = state.busy || (state.step === 'payment' && Boolean(email && !club.data)) ||
    (state.step === 'seats' ? !state.selected.length : !state.quote || state.quoting || Boolean(state.quoteError))

  /** Salir no libera los asientos: quedan en el carrito mientras dura el apartado, como en el sitio oficial. */
  function leave() {
    if (checkout.store.getState().hold) toast('Tus boletos siguen en el carrito mientras dure el tiempo.')
    // La compra se reemplaza en el historial: «Atrás» no regresa a ella.
    leaveTo(movie.data ? `/peliculas/${movie.data.slug}` : '/cartelera', true, { fromCheckout: true })
  }

  /** Otro horario de la misma película y cine: se liberan los asientos y se conservan los alimentos. */
  async function switchShowtime(target: Screening) {
    if (target.id === screeningId) return
    const current = checkout.store.getState()
    if (current.hold || current.selected.length) {
      const ok = await confirmAction({
        title: 'Cambiar de horario',
        text: `Se liberan los asientos que elegiste y eliges de nuevo en la función de las ${formatTime(target.startsAt, timeZone)}. Tus alimentos se conservan.`,
        cancelLabel: 'Quedarme en este horario',
        confirmLabel: 'Cambiar horario'
      })
      if (!ok) return
    }
    await release()
    clearActiveOrder(screeningId)
    seedCheckout(target.id, current)
    leaveTo(`/compra/${target.id}`, true)
  }

  const data = screening.data
  const siblings = useScreenings(data ? [data.complexId] : [], data?.businessDate ?? '', data?.movieId)

  // Una sola orden: al apartar los primeros asientos, los alimentos del carrito de este cine pasan a esta compra.
  const hasHold = Boolean(state.hold)
  useEffect(() => {
    if (!hasHold || !data) return
    const cart = cartStore.getState()
    if (!cart.lines.length || cart.complexId !== data.complexId) return
    const items = [...checkout.store.getState().items]
    for (const line of cart.lines) {
      const existing = items.findIndex(item => item.key === line.key)
      if (existing >= 0) items[existing] = { ...items[existing]!, quantity: Math.min(10, items[existing]!.quantity + line.quantity) }
      else items.push(line)
    }
    set({ items })
    cart.clear()
    toast('Agregamos tus alimentos del carrito a esta compra.')
  }, [hasHold, data, checkout.store, set])

  // El carrito muestra la compra en curso con lo que hay aquí, al instante (también los asientos que se marcan o
  // desmarcan en el mapa); sin apartado (vencido o liberado) o sin asientos elegidos se quita.
  const complexName = useAppStore(app => data ? app.complexById(data.complexId)?.name ?? '' : '')
  useEffect(() => {
    if (!state.restored) return
    const seatIds = state.hold ? state.selected.filter(id => state.hold!.seatIds.includes(id)) : []
    if (!state.hold || !seatIds.length) {
      clearActiveOrder(screeningId)
      return
    }
    if (!data || !movie.data || !prices.data) return
    // Con boletos en el carrito solo queda elegido el cine de esos boletos.
    const { selectedComplexIds } = appStore.getState()
    if (selectedComplexIds.length !== 1 || selectedComplexIds[0] !== data.complexId) appStore.getState().selectComplexes([data.complexId])
    const priceOf = (type: string) => prices.data.find(price => price.ticketTypeId === type)
    activeOrderStore.getState().set({
      screeningId, holdId: state.hold.id, expiresAt: state.hold.expiresAt.toISOString(),
      movieTitle: movie.data.title, movieSlug: movie.data.slug, complexId: data.complexId, complexName,
      posterUrl: movie.data.posterUrl, accent: movie.data.accent, rating: movie.data.rating, businessDate: data.businessDate,
      startsAt: data.startsAt.toISOString(), room: `${data.room.label} · ${data.room.type.name} · ${data.projection.name} · ${data.language.name}`,
      seats: seatIds.map(id => {
        const price = priceOf(state.types[id] ?? 'tt-general')
        return { id, label: seatLabel(id), typeName: price?.name ?? 'General', priceCents: price?.priceCents ?? 0 }
      }),
      items: state.items, serviceFeeCents: prices.data[0]?.serviceFeeCents ?? 0,
      extraFeeCents: prices.data[0]?.extraFeeCents ?? 0, extraFeeLabel: prices.data[0]?.extraFeeLabel ?? null, step: state.step
    })
    // `seatLabel` depende del plano, que ya está en `layout`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.restored, state.hold, state.selected, state.types, state.items, state.step, data, movie.data, prices.data, layout, complexName, screeningId])
  const nextButton = (className: string) => (
    <button type="button" className={className} disabled={nextDisabled} onClick={() => void next()}>
      {state.busy ? 'Procesando…' : nextLabel}
    </button>
  )

  return (
    <div className={styles.checkout}>
      <header className={styles.top}>
        <button type="button" className={styles.back} onClick={() => void leave()}><ArrowLeft size={20} /> <span>Salir</span></button>
        <Link to="/" className={styles.brand} aria-label="Inicio"><BrandMark /></Link>
      </header>

      <StateView loading={screening.isPending || !state.restored} error={screening.error} skeleton="block" className="container page" onRetry={() => void screening.refetch()}>
        {data && data.status !== 'on-sale' && !state.hold
          ? (
            <div className="container page">
              <div className={`card ${styles.closed}`}>
                <h1>Esta función no está disponible</h1>
                <p className="muted">{data.status === 'sold-out' ? 'Se agotaron los boletos.' : 'La venta en línea ya cerró.'}</p>
                <Link to="/cartelera" className="btn btn-primary">Ver otros horarios</Link>
              </div>
            </div>
          )
          : data && (
            <div className={`container ${styles.layout}`}>
              <section>
                <ol className={styles.steps} aria-label="Pasos de la compra">
                  {steps.map((step, index) => (
                    <li key={step.id} className={cx(step.id === state.step && styles.current, index < stepIndex && styles.done)}>
                      <button type="button" disabled={index >= stepIndex} aria-current={step.id === state.step ? 'step' : undefined} onClick={() => back(step.id)}>
                        <i>{index < stepIndex ? <Check size={14} /> : index + 1}</i>{step.label}
                      </button>
                    </li>
                  ))}
                </ol>
                {!foodAllowed && state.step !== 'seats' && <p className={`notice ${styles.notice}`}>{FOOD_SAME_DAY_NOTICE}</p>}
                {state.error && <p className={`notice notice-error ${styles.notice}`} role="alert">{state.error}</p>}
                {state.quoteError && state.step !== 'seats' && <p className={`notice notice-error ${styles.notice}`} role="alert">{errorMessage(state.quoteError)}</p>}

                {state.step === 'seats'
                  ? (
                    <div className={styles.panel}>
                      <div className={styles.panelHead}>
                        <h1>Elige tus asientos</h1>
                        <p className={cx(styles.live, styles[seatMap.channel])}>
                          {seatMap.channel === 'connected' ? <Radio size={16} /> : <WifiOff size={16} />} {CHANNEL_TEXT[seatMap.channel]}
                        </p>
                      </div>
                      {siblings.data && siblings.data.length > 1 && (
                        <ShowtimeTabs screenings={siblings.data} currentId={screeningId} timeZone={timeZone} onPick={target => void switchShowtime(target)} />
                      )}
                      <p className="muted">Hasta {max} asientos por compra. Cada asiento que eliges queda apartado para ti mientras sigas activo en el sitio.</p>
                      <StateView loading={seatMap.layout.isPending || !seatMap.snapshot} error={seatMap.layout.error} skeleton="block" onRetry={() => void seatMap.layout.refetch()}>
                        {layout && seatMap.snapshot && (
                          <SeatMap layout={layout} statuses={seatMap.snapshot.seats} selected={selectedSet} mine={mineSet} limitReached={state.selected.length >= max} onToggle={onSeat} />
                        )}
                      </StateView>
                      {seatMap.stale && <p className="notice notice-warning" role="status">No pudimos actualizar la disponibilidad. Reintentando…</p>}
                    </div>
                  )
                  : state.step === 'tickets'
                    ? (
                      <div className={styles.panel}>
                        <h1>Tipos de boleto</h1>
                        <p className="muted">Todos tus boletos empiezan como <strong>General</strong>. Si alguno es para otra persona, cambia su tipo aquí.</p>
                        <StateView loading={prices.isPending} error={prices.error} skeleton="rows" onRetry={() => void prices.refetch()}>
                          <div className={styles.ticketRows}>
                            {(state.hold?.seatIds ?? []).map(seatId => (
                              <TicketTypePicker key={seatId} value={state.types[seatId] ?? ''} onChange={value => set({ types: { ...checkout.store.getState().types, [seatId]: value } })}
                                seatLabel={seatLabel(seatId)} prices={prices.data ?? []} />
                            ))}
                          </div>
                        </StateView>
                        {eligiblePromotions.length > 0
                          ? (
                            <div className={styles.promotion}>
                              <BaseSelect value={state.promotionId ?? ''} onChange={value => set({ promotionId: value || null })} label="Promoción para esta función" options={promotionOptions} />
                              <p className={`muted ${styles.small}`}>Solo se aplica una promoción por compra.</p>
                            </div>
                          )
                          : promotions.data
                            ? <p className={`muted ${styles.small}`}>No hay promociones para esta función.</p>
                            : promotions.error && <p className={`muted ${styles.small}`}>No pudimos consultar las promociones. Puedes continuar sin ellas.</p>}
                      </div>
                    )
                    : state.step === 'food'
                      ? (
                        <div className={styles.panel}>
                          <h1>¿Quieres algo de la dulcería?</h1>
                          <p className="muted">El mismo menú de la Dulcería. Se entrega con tus boletos y lo recoges con el código QR de tu compra. Es opcional; lo que agregues aparece en tu resumen, donde puedes editarlo.</p>
                          {/* Los alimentos de la compra se entregan antes de la función: no hay nada que elegir. */}
                          <PromoCodeField code={state.promoCode} result={state.quote?.promoCode ?? null}
                            onApply={code => set({ promoCode: code })} onRemove={() => set({ promoCode: null })} />
                          <FoodCatalog category={foodCategory} onCategory={setFoodCategory} complexId={complexId} onAdd={addItem} />
                        </div>
                      )
                      : (
                        <div className={styles.panel}>
                          <h1>Revisa y paga</h1>
                          <PaymentForm key={email ?? 'guest'} ref={paymentForm} initialEmail={email}
                            member={email ? club.data : null} memberRequired={Boolean(email)} busy={state.busy}
                            retryProfile={club.isError && !club.isFetching ? () => void club.refetch() : undefined}
                            points={club.data && state.quote ? { balanceCents: club.data.pointsBalanceCents, quote: state.quote } : null} />
                        </div>
                      )}
              </section>

              <OrderSummary movie={movie.data} screening={data} layout={layout}
                // Los mismos boletos que en el carrito: tipo, asiento, precio, «Editar» (vuelve a asientos) y quitar.
                seatRows={shownIds.map(id => {
                  const price = prices.data?.find(item => item.ticketTypeId === (state.types[id] ?? 'tt-general'))
                  return { id, label: seatLabel(id), typeName: price?.name ?? 'General', priceCents: price?.priceCents ?? 0 }
                })}
                onEditSeats={state.step === 'seats' ? undefined : () => goTo('seats')}
                onRemoveSeat={id => state.step === 'seats' ? toggleSeat(id, max) : void removeSeat(id)}
                seatIds={shownIds} quote={state.step === 'seats' ? null : state.quote} quoting={state.quoting}
                // Los alimentos se editan aquí, igual que en el carrito y en «Tu pedido» de la Dulcería.
                items={state.items} onItemQuantity={setItemQuantity}
                onItemReplace={(key, line) => set({ items: replaceLine(checkout.store.getState().items, key, line) })}
                onAddFood={!foodAllowed || state.step === 'food' || state.step === 'seats' ? undefined : () => goTo('food')} noFood={!foodAllowed}>
                {nextButton(`btn btn-primary btn-block ${styles.wideOnly}`)}
                {stepIndex > 0 && <button type="button" className="btn btn-ghost btn-block" onClick={() => goTo(steps[stepIndex - 1]!.id)}>Atrás</button>}
              </OrderSummary>

              {/* En pantallas angostas el resumen queda abajo: la acción principal siempre está a la mano. */}
              <div className={styles.mobileBar}>
                <p>
                  <strong>{mobileTotal}</strong>
                  <small>{mobileDetail}</small>
                </p>
                {nextButton('btn btn-primary')}
              </div>
            </div>
          )}
      </StateView>
    </div>
  )
}

