import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CheckoutPort } from '@/domain/ports'
import { ApiError } from '@/shared/lib/errors'
import { activeOrderStore, currentOrder, verifyActiveOrder, type ActiveOrder } from './activeOrder'
import { createCheckout, readSaved } from './useCheckout'
import type { Quote } from '@/domain/models'

const hold = (seatIds: string[]) => ({ id: 'h1', screeningId: 's1', seatIds, expiresAt: new Date(Date.now() + 7 * 60_000) })

function setup() {
  const port = {
    createHold: vi.fn((_screening: string, seatIds: string[]) => Promise.resolve(hold(seatIds))),
    updateHold: vi.fn((_id: string, seatIds: string[]) => Promise.resolve(hold(seatIds))),
    getHold: vi.fn(),
    releaseHold: vi.fn(() => Promise.resolve()),
    createQuote: vi.fn(() => new Promise(() => undefined)),
    createPurchase: vi.fn(),
    findPurchaseByKey: vi.fn()
  }
  return { port, api: createCheckout(port as unknown as CheckoutPort, 's1', () => '3') }
}

beforeEach(() => {
  sessionStorage.clear()
  activeOrderStore.getState().set(null)
})

describe('apartado de asientos', () => {
  it('tocar asientos solo los marca; se apartan al confirmar', async () => {
    const { port, api } = setup()
    api.toggleSeat('a1', 10)
    api.toggleSeat('a2', 10)
    api.toggleSeat('a1', 10)
    api.toggleSeat('a3', 10)
    expect(api.store.getState().selected).toEqual(['a2', 'a3'])
    expect(port.createHold).not.toHaveBeenCalled()
    expect(port.updateHold).not.toHaveBeenCalled()

    await api.confirmSeats(() => Promise.resolve())
    expect(port.createHold).toHaveBeenCalledTimes(1)
    expect(port.createHold.mock.calls[0]?.slice(0, 2)).toEqual(['s1', ['a2', 'a3']])
    expect(api.store.getState().step).toBe('tickets')
  })

  it('si al confirmar alguien ya tomó un asiento, lo quita y avisa', async () => {
    const { port, api } = setup()
    port.createHold.mockRejectedValueOnce(new ApiError({ status: 409, code: 'SEAT_CONFLICT', extra: { conflictingSeatIds: ['a2'] } }))
    const refresh = vi.fn(() => Promise.resolve())
    api.toggleSeat('a1', 10)
    api.toggleSeat('a2', 10)
    await api.confirmSeats(refresh)
    expect(api.store.getState().selected).toEqual(['a1'])
    expect(api.store.getState().step).toBe('seats')
    expect(refresh).toHaveBeenCalled()
  })
})

describe('apartado al confirmar el pago', () => {
  const customer = { firstName: 'Ana', lastName: 'López', email: 'ana@example.test' }
  const purchase = { id: 'WEB-QA', status: 'confirmed', payment: { kind: 'none' } }

  function setupPayment() {
    const { port, api } = setup()
    const reservation = hold(['a1'])
    api.set({ hold: reservation, step: 'payment', quote: { id: 'q1', expiresAt: reservation.expiresAt } as Quote })
    api.persist()
    activeOrderStore.getState().set({ screeningId: 's1', holdId: reservation.id, expiresAt: reservation.expiresAt.toISOString() } as ActiveOrder)
    port.getHold.mockRejectedValue(new ApiError({ status: 409, code: 'HOLD_EXPIRED' }))
    return { port, api }
  }

  it.each(['directo', 'recuperado'] as const)('limpia el carrito antes de abrir el comprobante con pago %s', async mode => {
    const { port, api } = setupPayment()
    if (mode === 'directo') port.createPurchase.mockResolvedValue(purchase)
    else {
      port.createPurchase.mockRejectedValue(new ApiError({ status: 0, code: 'NETWORK' }))
      port.findPurchaseByKey.mockResolvedValue(purchase)
    }

    expect(await api.pay(customer, 'card', null, true)).toBe(purchase.id)
    expect(readSaved('s1')).toBeNull()
    expect(currentOrder()).toBeNull()
    expect(api.store.getState().hold).toBeNull()
    expect(await verifyActiveOrder(port)).toBe(false)
    expect(port.getHold).not.toHaveBeenCalled()
    expect(port.releaseHold).not.toHaveBeenCalled()
  })

  it('conserva el apartado tras un rechazo y permite detectar su pérdida real', async () => {
    const { port, api } = setupPayment()
    port.createPurchase.mockRejectedValue(new ApiError({ status: 409, code: 'PAYMENT_DECLINED' }))

    expect(await api.pay(customer, 'card', null, true)).toBeNull()
    expect(readSaved('s1')?.holdId).toBe('h1')
    expect(currentOrder()?.holdId).toBe('h1')
    expect(await verifyActiveOrder(port)).toBe(true)
    expect(currentOrder()).toBeNull()
  })
})
