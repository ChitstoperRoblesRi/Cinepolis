/**
 * Limpieza de lo que el cliente fue eligiendo en el sitio.
 * - `emptyCart`: al cerrar sesión. Vacía el carrito (libera los asientos apartados, quita boletos y alimentos) y olvida
 *   las compras en curso de la pestaña con sus promociones, folios y tarjeta.
 * - `freshStart`: al vencer por inactividad. Además olvida los cines elegidos y lo consultado: el sitio queda como una
 *   visita nueva. La sesión del Club no se cierra; el historial de compras como invitado de este navegador se conserva.
 */
import type { QueryClient } from '@tanstack/react-query'
import type { CheckoutPort } from '@/domain/ports'
import { appStore } from '@/app/stores/app'
import { cartStore } from '@/app/stores/cart'
import { activeOrderStore, currentOrder } from '@/features/checkout/activeOrder'
import { cancelOrder } from '@/features/checkout/orderGuard'
import { PENDING_TICKET_CODE_KEY } from '@/features/food/selection'
import { session } from '@/shared/lib/storage'

/** Claves de la pestaña con compras en curso: una por función y las claves de idempotencia de los pagos. */
const SHOPPING_PREFIXES = ['cp-checkout-', 'cp-purchase-keys']

function forgetShoppingKeys() {
  try {
    const keys = Array.from({ length: sessionStorage.length }, (_, index) => sessionStorage.key(index) ?? '')
    for (const key of keys) if (SHOPPING_PREFIXES.some(prefix => key.startsWith(prefix))) session.remove(key)
  } catch { /* Sin almacenamiento de la pestaña no hay nada guardado. */ }
  session.remove(PENDING_TICKET_CODE_KEY)
}

export async function emptyCart(checkout: Pick<CheckoutPort, 'releaseHold'>) {
  const order = currentOrder()
  if (order) await cancelOrder(checkout, order)
  cartStore.getState().clear()
  activeOrderStore.getState().set(null)
  forgetShoppingKeys()
}

export async function freshStart(checkout: Pick<CheckoutPort, 'releaseHold'>, queryClient: Pick<QueryClient, 'clear'>) {
  await emptyCart(checkout)
  appStore.getState().resetSelection()
  queryClient.clear()
}
