/**
 * Reglas del carrito: todo lo que hay en él es de un solo cine.
 * - Mientras haya boletos, solo cuenta un cine: el de esos boletos.
 * - Elegir otro cine, o empezar otra función, cancela la compra en curso (boletos y alimentos), previo aviso.
 * - Con alimentos sin boletos pasa lo mismo: elegir otro cine o abrir una función de otro cine vacía el carrito, previo aviso.
 * El aviso sale en la página donde está el usuario; si elige conservar su compra, se queda ahí.
 */
import type { CatalogPort, CheckoutPort } from '@/domain/ports'
import { cartStore } from '@/app/stores/cart'
import { appStore } from '@/app/stores/app'
import { confirmAction } from '@/shared/feedback'
import { formatTime } from '@/shared/lib/datetime'
import { activeOrderStore, currentOrder, type ActiveOrder } from './activeOrder'
import { forgetCheckout, readSaved, seedCheckout } from './useCheckout'

const describe = (order: ActiveOrder) =>
  `${order.seats.length} ${order.seats.length === 1 ? 'boleto' : 'boletos'} para ${order.movieTitle} a las ${formatTime(new Date(order.startsAt))}`

/** Libera los asientos y vacía el carrito completo, productos incluidos. */
export async function cancelOrder(checkout: Pick<CheckoutPort, 'releaseHold'>, order: ActiveOrder) {
  await checkout.releaseHold(order.holdId).catch(() => undefined)
  forgetCheckout(order.screeningId)
  activeOrderStore.getState().set(null)
  cartStore.getState().clear()
}

/**
 * Antes de cambiar los cines elegidos. Con boletos en el carrito, cualquier selección distinta de su cine
 * pide confirmar y, si se acepta, cancela todo el carrito. Devuelve si se puede aplicar el cambio.
 */
export async function confirmComplexChange(nextIds: string[], checkout: Pick<CheckoutPort, 'releaseHold'>): Promise<boolean> {
  const order = currentOrder()
  if (!order) return confirmFoodCartChange(nextIds)
  if (nextIds.length === 1 && nextIds[0] === order.complexId) return true
  const ok = await confirmAction({
    title: 'Cambiar de cine',
    text: `Tienes ${describe(order)} en ${order.complexName}. Con boletos en el carrito solo puedes tener ese cine; si eliges otro, se liberan tus asientos y se vacía el carrito, productos incluidos.`,
    cancelLabel: 'Conservar mi compra',
    confirmLabel: 'Cambiar de cine',
    danger: true
  })
  if (ok) await cancelOrder(checkout, order)
  return ok
}

const foodCartComplex = () => {
  const { lines, complexId } = cartStore.getState()
  return lines.length && complexId ? complexId : null
}
const complexLabel = (id: string) => {
  const complex = appStore.getState().complexById(id)
  return complex ? `${complex.name}${complex.kind === 'vip' ? ' VIP' : ''}` : 'otro cine'
}

/** Alimentos sin boletos: elegir cualquier otro cine pide confirmar y vacía el carrito. */
async function confirmFoodCartChange(nextIds: string[]): Promise<boolean> {
  const cartComplex = foodCartComplex()
  if (!cartComplex || (nextIds.length === 1 && nextIds[0] === cartComplex)) return true
  const ok = await confirmAction({
    title: 'Cambiar de cine',
    text: `Tu carrito tiene alimentos de ${complexLabel(cartComplex)}. Solo puedes comprar en un cine a la vez; si eliges otro, se vacía el carrito.`,
    cancelLabel: 'Conservar mi carrito',
    confirmLabel: 'Cambiar de cine',
    danger: true
  })
  if (ok) cartStore.getState().clear()
  return ok
}

/** Si la navegación a una función debe detenerse para preguntar (otra compra de boletos o alimentos en el carrito). */
export function needsOpenConfirm(screeningId: string): boolean {
  const order = currentOrder()
  return Boolean((order && order.screeningId !== screeningId) || foodCartComplex())
}

/**
 * Antes de abrir una función: primero la compra de boletos en curso y luego los alimentos del carrito,
 * que deben ser del mismo cine que la función. Devuelve si se puede continuar.
 */
export async function confirmOpenScreening(screeningId: string, ports: { checkout: Pick<CheckoutPort, 'releaseHold'>; catalog: Pick<CatalogPort, 'getScreening'> }): Promise<boolean> {
  if (!(await confirmReplaceOrder(screeningId, ports))) return false
  const cartComplex = foodCartComplex()
  if (!cartComplex) return true
  const target = await ports.catalog.getScreening(screeningId).catch(() => null)
  if (!target || target.complexId === cartComplex) return true
  const ok = await confirmAction({
    title: 'Tu carrito es de otro cine',
    text: `Tu carrito tiene alimentos de ${complexLabel(cartComplex)} y esta función es en ${complexLabel(target.complexId)}. Solo puedes comprar en un cine a la vez; si continúas, se vacía el carrito.`,
    cancelLabel: 'Conservar mi carrito',
    confirmLabel: 'Vaciar y continuar',
    danger: true
  })
  if (ok) cartStore.getState().clear()
  return ok
}

/**
 * Antes de abrir otra función con boletos en el carrito. Si se acepta, se liberan esos asientos;
 * los alimentos pasan a la nueva función si es del mismo cine. Devuelve si se puede continuar.
 */
export async function confirmReplaceOrder(screeningId: string, ports: { checkout: Pick<CheckoutPort, 'releaseHold'>; catalog: Pick<CatalogPort, 'getScreening'> }): Promise<boolean> {
  const order = currentOrder()
  if (!order || order.screeningId === screeningId) return true
  const ok = await confirmAction({
    title: 'Ya tienes boletos en tu carrito',
    text: `Tienes ${describe(order)}. Si continúas con esta función, esos asientos se liberan.`,
    cancelLabel: 'Conservar mis boletos',
    confirmLabel: 'Cambiar de función'
  })
  if (!ok) return false
  const saved = readSaved(order.screeningId)
  await ports.checkout.releaseHold(order.holdId).catch(() => undefined)
  forgetCheckout(order.screeningId)
  activeOrderStore.getState().set(null)
  const target = await ports.catalog.getScreening(screeningId).catch(() => null)
  if (saved && target?.complexId === order.complexId) seedCheckout(screeningId, saved)
  return true
}

/** Id de la función si la ruta es la compra de boletos (`/compra/:id`). */
export function checkoutTarget(pathname: string): string | null {
  return /^\/compra\/([^/]+)\/?$/.exec(pathname)?.[1] ?? null
}
