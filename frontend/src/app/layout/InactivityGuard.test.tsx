import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { ServicesContext } from '@/app/services'
import { cartStore } from '@/app/stores/cart'
import { activeOrderStore, type ActiveOrder } from '@/features/checkout/activeOrder'
import type { Services } from '@/domain/ports'
import InactivityGuard, { COUNTDOWN_MS, IDLE_MS } from './InactivityGuard'

const line = { productId: 'p1', quantity: 1, choices: [], name: 'Palomitas', detail: '', estimateCents: 9000, requiresTicketCode: false }

function setup() {
  const checkout = {
    renewHold: vi.fn((holdId: string) => Promise.resolve({ id: holdId, screeningId: 's1', seatIds: ['a1'], expiresAt: new Date(Date.now() + 7 * 60_000) })),
    releaseHold: vi.fn(() => Promise.resolve())
  }
  render(
    <ServicesContext value={{ checkout } as unknown as Services}>
      <MemoryRouter><InactivityGuard /></MemoryRouter>
    </ServicesContext>
  )
  return checkout
}

const advance = (ms: number) => act(() => { vi.advanceTimersByTime(ms) })

beforeEach(() => {
  vi.useFakeTimers()
  sessionStorage.clear()
  cartStore.getState().clear()
  activeOrderStore.getState().set(null)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('vencimiento por inactividad', () => {
  it('sin nada en el carrito no avisa', () => {
    setup()
    advance(IDLE_MS + 1000)
    expect(screen.queryByText('¿Sigues ahí?')).toBeNull()
  })

  it('avisa tras la inactividad, «Continuar compra» reinicia y al llegar a cero vacía el carrito', () => {
    setup()
    act(() => cartStore.getState().add('3', line))
    advance(IDLE_MS + 1000)
    expect(screen.getByText('¿Sigues ahí?')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Continuar compra' }))
    expect(screen.queryByText('¿Sigues ahí?')).toBeNull()

    // Vuelve a salir al quedarse inactivo otra vez y, sin respuesta, la sesión expira.
    advance(IDLE_MS + 1000)
    expect(screen.getByText('¿Sigues ahí?')).toBeTruthy()
    advance(COUNTDOWN_MS)
    expect(cartStore.getState().lines).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'Ir a la página principal' })).toBeTruthy()
  })

  it('en otra pestaña la cuenta sigue: al volver, mover el mouse no la reinicia', () => {
    setup()
    act(() => cartStore.getState().add('3', line))
    // Pestaña oculta: el navegador detiene los temporizadores, pero el reloj sigue.
    vi.setSystemTime(Date.now() + IDLE_MS + 2 * 60_000)
    act(() => { fireEvent.pointerMove(window) })
    expect(screen.getByText('¿Sigues ahí?')).toBeTruthy()
    expect(screen.getByRole('timer').textContent).toBe('8:00')
  })

  it('al volver después de que llegó a cero, la sesión ya expiró', () => {
    setup()
    act(() => cartStore.getState().add('3', line))
    vi.setSystemTime(Date.now() + IDLE_MS + COUNTDOWN_MS + 60_000)
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(cartStore.getState().lines).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'Ir a la página principal' })).toBeTruthy()
  })

  it('con boletos renueva el apartado mientras el cliente sigue activo', () => {
    const checkout = setup()
    const order: ActiveOrder = {
      screeningId: 's1', holdId: 'h1', expiresAt: new Date(Date.now() + 7 * 60_000).toISOString(), movieTitle: 'Duna', movieSlug: 'duna',
      complexId: '3', complexName: 'Las Américas', startsAt: new Date(Date.now() + 3_600_000).toISOString(), room: 'Sala 1',
      seats: [{ id: 'a1', label: 'A1', typeName: 'General', priceCents: 9000 }], items: [], serviceFeeCents: 0, step: 'seats'
    }
    act(() => activeOrderStore.getState().set(order))
    advance(3 * 60_000)
    expect(checkout.renewHold).toHaveBeenCalledWith('h1')
    expect(checkout.renewHold.mock.calls.length).toBeGreaterThanOrEqual(3)
  })
})
