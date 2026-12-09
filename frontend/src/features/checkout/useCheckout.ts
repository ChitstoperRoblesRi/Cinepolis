/**
 * Máquina de estados de la compra de boletos.
 * El navegador solo propone (asientos, tipos, promoción, alimentos); el servidor aparta, cotiza y cobra.
 * Lo mínimo para recuperar la compra tras recargar se guarda en sessionStorage, nunca precios ni datos de pago.
 *
 * El estado vive en un almacén propio de cada pantalla de compra: las operaciones asíncronas
 * leen siempre el valor actual y no una copia vieja del render.
 */
import { useEffect, useRef, useState } from 'react'
import { createStore, useStore, type StoreApi } from 'zustand'
import { useServices } from '@/app/services'
import type { CheckoutPort } from '@/domain/ports'
import type { Customer, Hold, PointsUse, PromotionPick, Purchase, Quote, QuoteRequest } from '@/domain/models'
import type { CartLine } from '@/app/stores/cart'
import { ApiError, toApiError } from '@/shared/lib/errors'
import { errorMessage } from '@/shared/lib/messages'
import { newIdempotencyKey } from '@/shared/lib/ids'
import { serverNow } from '@/shared/lib/clock'
import { session } from '@/shared/lib/storage'
import { clearActiveOrder, keepItemsInCart } from './activeOrder'

export type Step = 'seats' | 'tickets' | 'food' | 'payment'
export const STEPS: { id: Step; label: string }[] = [
  { id: 'seats', label: 'Asientos' },
  { id: 'tickets', label: 'Boletos' },
  { id: 'food', label: 'Alimentos' },
  { id: 'payment', label: 'Pago' }
]

export interface Saved {
  holdId: string | null
  step: Step
  types: Record<string, string>
  /** Promociones elegidas y folios escritos. La tarjeta Mastercard no se guarda: se valida de nuevo al recargar. */
  promotions?: PromotionPick[]
  codes?: string[]
  items: CartLine[]
  pickup: 'before' | 'during'
  purchaseKey: string | null
}

export interface CheckoutState {
  step: Step
  /**
   * Asientos elegidos en el mapa, solo en este navegador. Se apartan en el servidor al confirmarlos (`confirmSeats`);
   * hasta entonces los demás clientes los ven libres. Con un apartado previo (al volver al mapa), los desmarcados siguen
   * apartados hasta confirmar de nuevo o salir del paso o de la pestaña (`releaseParked`).
   */
  selected: string[]
  hold: Hold | null
  /** Tipo de boleto por asiento. */
  types: Record<string, string>
  /** Promociones elegidas, en el orden en que se agregaron: cada una toma los primeros asientos libres. */
  promotions: PromotionPick[]
  /** Folios (cupones) escritos por el cliente. */
  codes: string[]
  /** Tarjeta Mastercard validada: solo la credencial del servidor y la terminación, y solo en memoria. */
  card: { token: string; last4: string } | null
  items: CartLine[]
  pickup: 'before' | 'during'
  quote: Quote | null
  quoteError: ApiError | null
  quoting: boolean
  busy: boolean
  /** Hay una operación con el apartado en curso (marcar, liberar): los eventos de la sala pueden llegar antes que su respuesta. */
  syncing: boolean
  error: string | null
  conflicts: string[]
  purchaseKey: string | null
  restored: boolean
}

const savedKey = (screeningId: string) => `cp-checkout-${screeningId}`

/**
 * Olvida la compra en curso de una función. Se llama cuando el pago ya no puede reintentarse
 * (confirmado, cancelado). Tras un rechazo se conserva para recuperar el apartado.
 */
export function forgetCheckout(screeningId: string) {
  session.remove(savedKey(screeningId))
}

/** Lo guardado de la compra en curso de una función (lo lee el carrito fuera de la pantalla de compra). */
export function readSaved(screeningId: string): Saved | null {
  return session.get<Saved | null>(savedKey(screeningId), null)
}

export function writeSaved(screeningId: string, saved: Saved) {
  session.set(savedKey(screeningId), saved)
}

/** Empieza una compra nueva conservando los alimentos y los folios de otra (al cambiar de horario). */
export function seedCheckout(screeningId: string, from: Pick<Saved, 'items' | 'pickup' | 'codes'>) {
  writeSaved(screeningId, {
    holdId: null, step: 'seats', types: {}, promotions: [], codes: from.codes ?? [], items: from.items, pickup: from.pickup,
    purchaseKey: null
  })
}

/**
 * Las promociones elegidas como las dejó la cotización: una que ya no aplica se quita y una que aplica menos veces
 * (por ejemplo, al quitar un asiento) se reduce. Devuelve la misma lista si no cambia nada.
 */
export function syncPicks(picks: PromotionPick[], quote: Quote): PromotionPick[] {
  const next = picks.flatMap(pick => {
    const item = quote.promotions.find(promotion => promotion.id === pick.id)
    if (!item || item.status !== 'applied') return []
    return [{ id: pick.id, quantity: Math.min(pick.quantity, item.quantity) }]
  })
  return next.length === picks.length && next.every((pick, index) => pick.quantity === picks[index]!.quantity) ? picks : next
}

const initialState = (): CheckoutState => ({
  step: 'seats',
  selected: [],
  hold: null,
  types: {},
  promotions: [],
  codes: [],
  card: null,
  items: [],
  pickup: 'before',
  quote: null,
  quoteError: null,
  quoting: false,
  busy: false,
  syncing: false,
  error: null,
  conflicts: [],
  purchaseKey: null,
  restored: false
})

export function createCheckout(checkout: CheckoutPort, screeningId: string, getComplexId: () => string | null) {
  const store: StoreApi<CheckoutState> = createStore<CheckoutState>(initialState)
  const get = store.getState
  const set = (patch: Partial<CheckoutState>) => store.setState(patch)
  const storageKey = savedKey(screeningId)

  function persist() {
    const state = get()
    session.set(storageKey, {
      holdId: state.hold?.id ?? null, step: state.step, types: state.types, promotions: state.promotions, codes: state.codes,
      items: state.items, pickup: state.pickup, purchaseKey: state.purchaseKey
    } satisfies Saved)
  }

  function forget() {
    session.remove(storageKey)
  }

  function completePurchase(purchase: Purchase): string {
    if (purchase.status !== 'payment-pending' && purchase.status !== 'payment-failed') {
      // Al volver a mostrar el encabezado, el carrito ya debe reflejar la venta confirmada.
      quoteRun++
      set({ hold: null, selected: [], quote: null, quoting: false, purchaseKey: null })
      forget()
      clearActiveOrder(screeningId)
    }
    return purchase.id
  }

  /**
   * Recupera la compra en curso. Devuelve el id de compra si ya se había pagado.
   * `startStep` abre un paso concreto (el carrito manda a los asientos para editarlos).
   */
  async function restore(startStep?: Step): Promise<string | null> {
    const saved = session.get<Saved | null>(storageKey, null)
    try {
      if (saved?.purchaseKey) {
        const purchase = await checkout.findPurchaseByKey(saved.purchaseKey)
        if (purchase && purchase.status !== 'payment-failed') return completePurchase(purchase)
      }
      if (saved?.holdId) {
        const hold = await checkout.getHold(saved.holdId)
        set({
          hold, selected: [...hold.seatIds],
          types: Object.fromEntries(hold.seatIds.map(id => [id, saved.types[id] ?? 'tt-general'])),
          promotions: saved.promotions ?? [], codes: saved.codes ?? [],
          items: saved.items, pickup: saved.pickup, step: startStep ?? saved.step, purchaseKey: null
        })
        if (get().step !== 'seats') void requote()
      } else if (saved?.items.length) {
        // Sin asientos todavía, pero con alimentos traídos de otro horario.
        set({ items: saved.items, pickup: saved.pickup, codes: saved.codes ?? [] })
      }
    } catch {
      // El apartado venció o ya no existe: se empieza de nuevo sin mostrar error.
      forget()
    } finally {
      set({ restored: true })
    }
    return null
  }

  /** Las operaciones con el apartado se encadenan para que dos clics rápidos no se crucen. */
  let queue: Promise<unknown> = Promise.resolve()
  let pending = 0
  function enqueue<T>(task: () => Promise<T>): Promise<T> {
    pending++
    set({ syncing: true })
    const run = queue.then(task, task).finally(() => { if (--pending === 0) set({ syncing: false }) })
    queue = run.catch(() => undefined)
    return run
  }

  /** Asientos desmarcados que siguen apartados para este cliente. */
  const parked = () => {
    const { hold, selected } = get()
    return (hold?.seatIds ?? []).filter(id => !selected.includes(id))
  }

  /**
   * Marca o desmarca un asiento solo en este navegador: nadie más lo ve ocupado hasta que el cliente confirma los
   * asientos (`confirmSeats` los aparta en el servidor). Si al confirmar alguien ya tomó uno, se avisa ahí.
   * Al volver al mapa con asientos ya apartados, los desmarcados siguen apartados hasta confirmar de nuevo
   * o salir del paso o de la pestaña (`releaseParked`).
   */
  function toggleSeat(seatId: string, max: number) {
    const { selected } = get()
    set({ error: null, conflicts: [] })
    if (selected.includes(seatId)) {
      set({ selected: selected.filter(id => id !== seatId) })
      persist()
      return
    }
    if (selected.length >= max) {
      set({ error: `Puedes elegir hasta ${max} asientos por compra.` })
      return
    }
    set({ selected: [...selected, seatId] })
    persist()
  }

  /** Libera los asientos desmarcados que seguían apartados (al salir del paso de asientos o de la pestaña). */
  function releaseParked(): Promise<void> {
    return enqueue(async () => {
      const hold = get().hold
      if (!hold || !parked().length) return
      const keep = get().selected
      try {
        if (!keep.length) {
          await checkout.releaseHold(hold.id)
          // Sin boletos, los alimentos elegidos se quedan en el carrito de dulcería.
          const complexId = getComplexId()
          if (complexId && get().items.length) {
            keepItemsInCart(complexId, get().items)
            set({ items: [] })
          }
          set({ hold: null })
          forget()
          return
        }
        set({ hold: await checkout.updateHold(hold.id, keep) })
        persist()
      } catch {
        // Si el apartado ya venció, no hay nada que liberar.
      }
    })
  }

  function holdMatches() {
    const { hold, selected } = get()
    return hold !== null && hold.seatIds.length === selected.length && selected.every(id => hold.seatIds.includes(id))
  }

  /** Quita un boleto desde el resumen en los pasos siguientes: se libera y se vuelve a cotizar; sin boletos, regresa a asientos. */
  async function removeSeat(seatId: string) {
    const { selected, types } = get()
    set({ selected: selected.filter(id => id !== seatId), types: Object.fromEntries(Object.entries(types).filter(([id]) => id !== seatId)) })
    await releaseParked()
    if (!get().selected.length) {
      set({ step: 'seats', quote: null })
      persist()
      return
    }
    persist()
    void requote()
  }

  async function confirmSeats(onConflict: () => Promise<void>) {
    if (!get().selected.length || get().busy) return
    set({ busy: true, error: null })
    // Termina de apartar lo que se marcó y libera lo desmarcado antes de continuar.
    await queue
    try {
      let hold = get().hold
      if (!hold) hold = await checkout.createHold(screeningId, get().selected, newIdempotencyKey())
      else if (!holdMatches()) hold = await checkout.updateHold(hold.id, get().selected)
      // El apartado del servidor manda; los tipos de los asientos que salieron se descartan.
      const types = get().types
      set({
        hold,
        selected: [...hold.seatIds],
        types: Object.fromEntries(hold.seatIds.map(id => [id, types[id] ?? 'tt-general'])),
        step: 'tickets'
      })
      persist()
      void requote()
    } catch (error) {
      const apiError = toApiError(error)
      if (apiError.code === 'SEAT_CONFLICT') {
        const taken = Array.isArray(apiError.extra.conflictingSeatIds) ? apiError.extra.conflictingSeatIds as string[] : []
        set({ conflicts: taken, selected: get().selected.filter(id => !taken.includes(id)) })
        await onConflict()
      } else if (apiError.code === 'HOLD_EXPIRED' || apiError.code === 'NOT_FOUND') {
        set({ hold: null })
      }
      set({ error: errorMessage(apiError) })
    } finally {
      set({ busy: false })
    }
  }

  function request(): QuoteRequest | null {
    const state = get()
    const complexId = getComplexId()
    if (!state.hold || !complexId) return null
    return {
      complexId,
      holdId: state.hold.id,
      ticketCodeGrant: null,
      // En el orden en que se eligieron: las promociones toman los primeros asientos.
      tickets: state.hold.seatIds.map(seatId => ({ seatId, ticketTypeId: state.types[seatId] ?? 'tt-general' })),
      items: state.items.map(({ productId, quantity, choices }) => ({ productId, quantity, choices })),
      pickup: state.items.length ? state.pickup : null,
      promotions: state.promotions,
      codes: state.codes,
      cardToken: state.card?.token ?? null
    }
  }

  let quoteRun = 0
  async function requote() {
    const body = request()
    if (!body) return
    const run = ++quoteRun
    set({ quoting: true })
    try {
      const quote = await checkout.createQuote(body)
      if (run !== quoteRun) return
      set({ quote, quoteError: null })
      // Si una promoción dejó de aplicar (o aplica menos veces), la selección se ajusta y se vuelve a cotizar.
      const picks = syncPicks(get().promotions, quote)
      if (picks !== get().promotions) set({ promotions: picks })
    } catch (error) {
      if (run !== quoteRun) return
      const apiError = toApiError(error)
      set({ quoteError: apiError })
      if (apiError.code === 'HOLD_EXPIRED') expire()
    } finally {
      if (run === quoteRun) set({ quoting: false })
    }
  }

  /**
   * Cada cambio en lo que se cotiza se guarda y vuelve a cotizar tras una pausa breve.
   * Devuelve la limpieza; se llama desde un efecto para que sobreviva al doble montaje de StrictMode.
   */
  function watch() {
    let timer = 0
    const unsubscribe = store.subscribe((state, previous) => {
      if (state.types === previous.types && state.promotions === previous.promotions && state.codes === previous.codes &&
        state.card === previous.card && state.items === previous.items && state.pickup === previous.pickup) return
      if (state.step === 'seats' || !state.hold) return
      persist()
      clearTimeout(timer)
      timer = window.setTimeout(() => void requote(), 250)
    })
    return () => {
      clearTimeout(timer)
      unsubscribe()
    }
  }

  function goTo(step: Step) {
    set({ error: null, step })
    persist()
  }

  function expire() {
    set({
      hold: null,
      quote: null,
      step: 'seats',
      error: 'Venció el tiempo para tus asientos. Elige de nuevo; tu selección se conservó si siguen libres.'
    })
    forget()
  }

  /** Paga con una clave de idempotencia por intento. Si se pierde la respuesta, se consulta por esa clave. */
  async function pay(customer: Customer, paymentMethod: string, points: PointsUse | null, termsAccepted: boolean, cardLast4?: string): Promise<string | null> {
    if (get().busy || !termsAccepted) return null
    set({ busy: true, error: null })
    try {
      const current = get().quote
      if (!current || current.expiresAt.getTime() - serverNow() < 5000) {
        await requote()
        if (!get().quote) throw get().quoteError ?? new ApiError({ status: 0, code: 'QUOTE_EXPIRED' })
      }
      const quote = get().quote!
      const purchaseKey = get().purchaseKey ?? newIdempotencyKey()
      set({ purchaseKey })
      persist()
      try {
        // Lo guardado se conserva: si el pago se rechaza, «Intentar de nuevo» recupera el apartado.
        const purchase = await checkout.createPurchase({ quoteId: quote.id, customer, paymentMethod, points, termsAccepted, ...(cardLast4 ? { cardLast4 } : {}) }, purchaseKey)
        const purchaseId = completePurchase(purchase)
        if (purchase.payment.kind === 'redirect') window.location.assign(purchase.payment.url)
        return purchaseId
      } catch (error) {
        const apiError = toApiError(error)
        if (apiError.code === 'NETWORK' || apiError.code === 'TIMEOUT' || apiError.status >= 500) {
          const found = await checkout.findPurchaseByKey(purchaseKey).catch(() => null)
          if (found) return completePurchase(found)
        }
        throw apiError
      }
    } catch (error) {
      const apiError = toApiError(error)
      if (apiError.code === 'QUOTE_EXPIRED' || apiError.code === 'QUOTE_CHANGED') {
        set({ purchaseKey: null })
        await requote()
      }
      if (apiError.code === 'HOLD_EXPIRED') expire()
      set({ error: errorMessage(apiError) })
      return null
    } finally {
      set({ busy: false })
    }
  }

  async function release() {
    const hold = get().hold
    forget()
    set({ hold: null })
    if (hold) await checkout.releaseHold(hold.id).catch(() => undefined)
  }

  return {
    store, set, restore, toggleSeat, releaseParked, removeSeat, holdMatches, confirmSeats, requote, goTo, expire, pay, release, persist, watch
  }
}

export type Checkout = ReturnType<typeof createCheckout>

export function useCheckout(screeningId: string, complexId: string | null) {
  const { checkout } = useServices()
  const complexRef = useRef(complexId)
  useEffect(() => { complexRef.current = complexId }, [complexId])
  // Una compra por función: la pantalla se vuelve a montar al cambiar de ruta.
  const [api] = useState(() => createCheckout(checkout, screeningId, () => complexRef.current))
  useEffect(() => api.watch(), [api])
  const state = useStore(api.store)
  return { state, ...api }
}
