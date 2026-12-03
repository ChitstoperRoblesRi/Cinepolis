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
import type { Customer, Hold, Quote, QuoteRequest } from '@/domain/models'
import type { CartLine } from '@/app/stores/cart'
import { ApiError, toApiError } from '@/shared/lib/errors'
import { errorMessage } from '@/shared/lib/messages'
import { newIdempotencyKey } from '@/shared/lib/ids'
import { serverNow } from '@/shared/lib/clock'
import { session } from '@/shared/lib/storage'
import { keepItemsInCart } from './activeOrder'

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
  promotionId: string | null
  items: CartLine[]
  pickup: 'before' | 'during'
  purchaseKey: string | null
  promoCode?: string | null
}

export interface CheckoutState {
  step: Step
  /**
   * Asientos elegidos en el mapa. Cada uno se aparta en el servidor al tocarlo, así que el carrito y los demás
   * clientes lo ven al instante. Uno que se desmarca sigue apartado (`hold` lo conserva) para poder volver a elegirlo,
   * hasta que se elige otro asiento, se sale del paso de asientos o de la pestaña (`releaseParked`).
   */
  selected: string[]
  hold: Hold | null
  /** Tipo de boleto por asiento. */
  types: Record<string, string>
  promotionId: string | null
  items: CartLine[]
  pickup: 'before' | 'during'
  /** Código promocional de alimentos aplicado por el cliente. */
  promoCode: string | null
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

/** Empieza una compra nueva conservando los alimentos y el código de otra (al cambiar de horario). */
export function seedCheckout(screeningId: string, from: Pick<Saved, 'items' | 'promoCode' | 'pickup'>) {
  writeSaved(screeningId, {
    holdId: null, step: 'seats', types: {}, promotionId: null, items: from.items, pickup: from.pickup,
    purchaseKey: null, promoCode: from.promoCode ?? null
  })
}

const initialState = (): CheckoutState => ({
  step: 'seats',
  selected: [],
  hold: null,
  types: {},
  promotionId: null,
  items: [],
  pickup: 'before',
  promoCode: null,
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

function createCheckout(checkout: CheckoutPort, screeningId: string, getComplexId: () => string | null) {
  const store: StoreApi<CheckoutState> = createStore<CheckoutState>(initialState)
  const get = store.getState
  const set = (patch: Partial<CheckoutState>) => store.setState(patch)
  const storageKey = savedKey(screeningId)

  function persist() {
    const state = get()
    session.set(storageKey, {
      holdId: state.hold?.id ?? null, step: state.step, types: state.types, promotionId: state.promotionId,
      items: state.items, pickup: state.pickup, purchaseKey: state.purchaseKey, promoCode: state.promoCode
    } satisfies Saved)
  }

  function forget() {
    session.remove(storageKey)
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
        if (purchase && purchase.status !== 'payment-failed') {
          forget()
          return purchase.id
        }
      }
      if (saved?.holdId) {
        const hold = await checkout.getHold(saved.holdId)
        set({
          hold, selected: [...hold.seatIds],
          types: Object.fromEntries(hold.seatIds.map(id => [id, saved.types[id] ?? 'tt-general'])),
          promotionId: saved.promotionId,
          items: saved.items, pickup: saved.pickup, promoCode: saved.promoCode ?? null, step: startStep ?? saved.step, purchaseKey: null
        })
        if (get().step !== 'seats') void requote()
      } else if (saved?.items.length) {
        // Sin asientos todavía, pero con alimentos traídos de otro horario.
        set({ items: saved.items, pickup: saved.pickup, promoCode: saved.promoCode ?? null })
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
   * Marca o desmarca un asiento. Marcar uno nuevo lo aparta en ese momento (y libera los desmarcados);
   * desmarcar lo conserva apartado; volver a marcar uno desmarcado no consulta al servidor.
   * `onConflict` refresca el mapa si el asiento ya lo tomó alguien más.
   */
  function toggleSeat(seatId: string, max: number, onConflict?: () => Promise<void>) {
    const { selected, hold } = get()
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
    if (hold?.seatIds.includes(seatId)) {
      set({ selected: [...selected, seatId] })
      persist()
      return
    }
    // Se marca de inmediato y se aparta; si falla, se desmarca.
    set({ selected: [...selected, seatId] })
    void enqueue(async () => {
      const wanted = get().selected
      if (!wanted.includes(seatId)) return
      try {
        const current = get().hold
        const next = current ? await checkout.updateHold(current.id, wanted) : await checkout.createHold(screeningId, wanted, newIdempotencyKey())
        // Solo salen los asientos pedidos que el servidor no apartó; los que se marcaron mientras tanto se apartan en
        // la siguiente operación de la cola (antes se borraban y el segundo de dos clics rápidos se desmarcaba).
        set({ hold: next, selected: get().selected.filter(id => next.seatIds.includes(id) || !wanted.includes(id)) })
        persist()
      } catch (error) {
        const apiError = toApiError(error)
        const lost = apiError.code === 'SEAT_CONFLICT' && Array.isArray(apiError.extra.conflictingSeatIds)
          ? apiError.extra.conflictingSeatIds as string[] : [seatId]
        // El apartado pudo cambiar a medias (se liberaron los desmarcados): se vuelve a leer.
        const current = get().hold
        let hold: Hold | null = current
        if (current) {
          try { hold = await checkout.getHold(current.id) } catch { hold = null }
        }
        set({
          hold,
          selected: get().selected.filter(id => !lost.includes(id) && (!hold || hold.seatIds.includes(id))),
          conflicts: lost,
          error: apiError.code === 'SEAT_CONFLICT' ? 'Ese asiento acaba de ocuparse. Elige otro lugar.' : errorMessage(apiError)
        })
        persist()
        if (apiError.code === 'SEAT_CONFLICT') await onConflict?.()
      }
    })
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
      tickets: state.hold.seatIds.map(seatId => ({ seatId, ticketTypeId: state.types[seatId] ?? 'tt-general' })),
      items: state.items.map(({ productId, quantity, choices }) => ({ productId, quantity, choices })),
      promotionId: state.promotionId,
      pickup: state.items.length ? state.pickup : null,
      promoCode: state.promoCode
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
      if (run === quoteRun) set({ quote, quoteError: null })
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
      if (state.types === previous.types && state.promotionId === previous.promotionId &&
        state.items === previous.items && state.pickup === previous.pickup && state.promoCode === previous.promoCode) return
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
  async function pay(customer: Customer, paymentMethod: string): Promise<string | null> {
    if (get().busy) return null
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
        const purchase = await checkout.createPurchase({ quoteId: quote.id, customer, paymentMethod }, purchaseKey)
        if (purchase.payment.kind === 'redirect') window.location.assign(purchase.payment.url)
        return purchase.id
      } catch (error) {
        const apiError = toApiError(error)
        if (apiError.code === 'NETWORK' || apiError.code === 'TIMEOUT' || apiError.status >= 500) {
          const found = await checkout.findPurchaseByKey(purchaseKey).catch(() => null)
          if (found) return found.id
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
