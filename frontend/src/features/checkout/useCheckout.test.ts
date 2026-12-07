import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CheckoutPort } from '@/domain/ports'
import { ApiError } from '@/shared/lib/errors'
import { createCheckout } from './useCheckout'

const hold = (seatIds: string[]) => ({ id: 'h1', screeningId: 's1', seatIds, expiresAt: new Date(Date.now() + 7 * 60_000) })

function setup() {
  const port = {
    createHold: vi.fn((_screening: string, seatIds: string[]) => Promise.resolve(hold(seatIds))),
    updateHold: vi.fn((_id: string, seatIds: string[]) => Promise.resolve(hold(seatIds))),
    getHold: vi.fn(),
    releaseHold: vi.fn(() => Promise.resolve()),
    createQuote: vi.fn(() => new Promise(() => undefined)),
    findPurchaseByKey: vi.fn()
  }
  return { port, api: createCheckout(port as unknown as CheckoutPort, 's1', () => '3') }
}

beforeEach(() => sessionStorage.clear())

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
