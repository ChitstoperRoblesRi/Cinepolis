/**
 * Compra de boletos en curso, visible desde el carrito aunque se salga de la pantalla de compra.
 * Los asientos siguen apartados hasta que vence el tiempo: el carrito los muestra, permite editarlos
 * y continuar. Lo que se cotiza y cobra sigue saliendo del servidor; aquí solo hay un resumen para mostrar.
 *
 * La fuente de los alimentos y tipos es lo guardado de la compra (`cp-checkout-{función}`);
 * este resumen se actualiza junto con ello.
 */
import { createStore, useStore } from 'zustand'
import { session } from '@/shared/lib/storage'
import { cartStore, type CartLine } from '@/app/stores/cart'
import type { Cents } from '@/shared/lib/money'
import type { CheckoutPort } from '@/domain/ports'
import { forgetCheckout, readSaved, writeSaved, type Step } from './useCheckout'

const KEY = 'cp-active-order'

export interface ActiveSeat {
  id: string
  label: string
  typeName: string
  priceCents: Cents
}

export interface ActiveOrder {
  /* Datos para mostrar la película igual que en el resumen de la compra (opcionales: las compras guardadas antes no los tienen). */
  posterUrl?: string | null
  accent?: string
  rating?: { code: string; description: string }
  /** Fecha de negocio de la función (YYYY-MM-DD). */
  businessDate?: string
  screeningId: string
  holdId: string
  /** Fin del apartado (ISO). */
  expiresAt: string
  movieTitle: string
  movieSlug: string
  complexId: string
  complexName: string
  startsAt: string
  room: string
  seats: ActiveSeat[]
  items: CartLine[]
  serviceFeeCents: Cents
  /** Cargo adicional por boleto (lentes 3D) y su concepto. Las compras guardadas antes no lo tienen. */
  extraFeeCents?: Cents
  extraFeeLabel?: string | null
  /** Promociones aplicadas en la última cotización, con su descuento. */
  promotions?: { id: string; title: string; quantity: number; discountCents: Cents }[]
  step: Step
}

interface State {
  order: ActiveOrder | null
  set: (order: ActiveOrder | null) => void
}

const vigente = (order: ActiveOrder | null) => order && Date.parse(order.expiresAt) > Date.now() ? order : null

export const activeOrderStore = createStore<State>(set => ({
  order: vigente(session.get<ActiveOrder | null>(KEY, null)),
  set(order) {
    if (order) session.set(KEY, order)
    else session.remove(KEY)
    set({ order })
  }
}))

export function useActiveOrder() {
  return useStore(activeOrderStore, state => vigente(state.order))
}

export function currentOrder() {
  return vigente(activeOrderStore.getState().order)
}

/** Olvida la compra en curso (pagada, cancelada o vencida). */
export function clearActiveOrder(screeningId?: string) {
  const order = activeOrderStore.getState().order
  if (!order || (screeningId && order.screeningId !== screeningId)) return
  activeOrderStore.getState().set(null)
}

/** Cambia los alimentos de la compra en curso desde fuera de la pantalla de compra. */
export function setOrderItems(items: CartLine[]) {
  const order = currentOrder()
  if (!order) return
  const saved = readSaved(order.screeningId)
  if (saved) writeSaved(order.screeningId, { ...saved, items, purchaseKey: null })
  activeOrderStore.getState().set({ ...order, items })
}

/**
 * Alimentos de una compra que se quedó sin boletos: pasan al carrito de dulcería del mismo cine, como en cinepolis.com
 * (quitar los boletos no quita los alimentos). Si el carrito tenía alimentos de otro cine, se reemplazan.
 */
export function keepItemsInCart(complexId: string, items: CartLine[]) {
  const cart = cartStore.getState()
  for (const { key: _key, ...line } of items) cart.add(complexId, line)
}

/** Quita boletos de la compra en curso. Si no queda ninguno, olvida la compra y sus alimentos pasan al carrito. */
export function setOrderSeats(seatIds: string[], holdExpiresAt: string) {
  const order = currentOrder()
  if (!order) return
  if (!seatIds.length) {
    const saved = readSaved(order.screeningId)
    keepItemsInCart(order.complexId, saved?.items ?? order.items)
    forgetCheckout(order.screeningId)
    activeOrderStore.getState().set(null)
    return
  }
  const saved = readSaved(order.screeningId)
  if (saved) {
    writeSaved(order.screeningId, {
      ...saved, purchaseKey: null,
      types: Object.fromEntries(Object.entries(saved.types).filter(([id]) => seatIds.includes(id)))
    })
  }
  activeOrderStore.getState().set({ ...order, expiresAt: holdExpiresAt, seats: order.seats.filter(seat => seatIds.includes(seat.id)) })
}

/**
 * Comprueba que el apartado de la compra en curso siga vivo. Con la API del equipo el apartado pertenece
 * a la conexión SignalR y se pierde al recargar; si ya no existe, la compra sale del carrito.
 * Devuelve true si se quitó.
 */
export async function verifyActiveOrder(checkout: Pick<CheckoutPort, 'getHold'>): Promise<boolean> {
  const order = currentOrder()
  if (!order) return false
  try {
    await checkout.getHold(order.holdId)
    return false
  } catch {
    if (currentOrder()?.holdId !== order.holdId) return false
    forgetCheckout(order.screeningId)
    activeOrderStore.getState().set(null)
    return true
  }
}

/** Total estimado para mostrar en el carrito: boletos, alimentos y cargos por boleto (servicio y lentes), sin promociones. */
export function orderEstimate(order: ActiveOrder): Cents {
  return Math.max(0, order.seats.reduce((sum, seat) => sum + seat.priceCents + order.serviceFeeCents + (order.extraFeeCents ?? 0), 0) +
    order.items.reduce((sum, line) => sum + line.estimateCents * line.quantity, 0) -
    (order.promotions ?? []).reduce((sum, item) => sum + item.discountCents, 0))
}
