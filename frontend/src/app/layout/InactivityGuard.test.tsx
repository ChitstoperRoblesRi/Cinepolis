import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ServicesContext } from '@/app/services'
import { appStore } from '@/app/stores/app'
import { cartStore } from '@/app/stores/cart'
import { activeOrderStore, type ActiveOrder } from '@/features/checkout/activeOrder'
import type { Services } from '@/domain/ports'
import InactivityGuard, { COUNTDOWN_MS, IDLE_MS, LAST_ACTIVITY_KEY } from './InactivityGuard'

const line = { productId: 'p1', quantity: 1, choices: [], name: 'Palomitas', detail: '', estimateCents: 9000, requiresTicketCode: false }

function setup() {
  const checkout = {
    renewHold: vi.fn((holdId: string) => Promise.resolve({ id: holdId, screeningId: 's1', seatIds: ['a1'], expiresAt: new Date(Date.now() + 7 * 60_000) })),
    releaseHold: vi.fn(() => Promise.resolve())
  }
  const account = { signOut: vi.fn(() => Promise.resolve({ kind: 'guest', email: null, displayName: null, csrfToken: null })) }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ServicesContext value={{ checkout, account } as unknown as Services}>
        <MemoryRouter><InactivityGuard /></MemoryRouter>
      </ServicesContext>
    </QueryClientProvider>
  )
  return { checkout, account }
}

const advance = (ms: number) => act(() => { vi.advanceTimersByTime(ms) })

beforeEach(() => {
  vi.useFakeTimers()
  sessionStorage.clear()
  localStorage.clear()
  cartStore.getState().clear()
  activeOrderStore.getState().set(null)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  appStore.getState().setSession({ kind: 'guest', email: null, displayName: null, csrfToken: null })
})

describe('vencimiento por inactividad', () => {
  it('aplica a todo el sitio: avisa aunque el carrito esté vacío y no antes de tiempo', () => {
    setup()
    advance(IDLE_MS - 2000)
    expect(screen.queryByText('¿Sigues ahí?')).toBeNull()
    advance(3000)
    expect(screen.getByText('¿Sigues ahí?')).toBeTruthy()
    expect(screen.queryByText(/Liberaremos tus asientos/)).toBeNull()
  })

  it('la actividad reinicia la cuenta: con el cliente interactuando no avisa', () => {
    setup()
    for (let minute = 0; minute < 20; minute++) {
      advance(60_000)
      act(() => { fireEvent.pointerMove(window) })
    }
    expect(screen.queryByText('¿Sigues ahí?')).toBeNull()
  })

  it('avisa tras la inactividad, «Continuar» reinicia y al llegar a cero vacía el carrito', () => {
    setup()
    act(() => cartStore.getState().add('3', line))
    advance(IDLE_MS + 1000)
    expect(screen.getByText('¿Sigues ahí?')).toBeTruthy()
    expect(screen.getByText(/Liberaremos tus asientos/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(screen.queryByText('¿Sigues ahí?')).toBeNull()

    // Vuelve a salir al quedarse inactivo otra vez y, sin respuesta, la sesión termina.
    advance(IDLE_MS + 1000)
    expect(screen.getByText('¿Sigues ahí?')).toBeTruthy()
    advance(COUNTDOWN_MS)
    expect(cartStore.getState().lines).toHaveLength(0)
    expect(screen.getByText('Empecemos de nuevo')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Ir a la página principal' })).toBeTruthy()
  })

  it('en otra pestaña la cuenta sigue: al volver, mover el mouse no la reinicia', () => {
    setup()
    // Pestaña oculta: el navegador detiene los temporizadores, pero el reloj sigue.
    vi.setSystemTime(Date.now() + IDLE_MS + 30_000)
    act(() => { fireEvent.pointerMove(window) })
    expect(screen.getByText('¿Sigues ahí?')).toBeTruthy()
    expect(screen.getByRole('timer').textContent).toBe(clockOf(COUNTDOWN_MS - 30_000))
  })

  it('al volver después de que llegó a cero, la sesión ya terminó', () => {
    setup()
    act(() => cartStore.getState().add('3', line))
    vi.setSystemTime(Date.now() + IDLE_MS + COUNTDOWN_MS + 60_000)
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(cartStore.getState().lines).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'Ir a la página principal' })).toBeTruthy()
  })

  it('la actividad en otra pestaña del sitio cuenta', () => {
    setup()
    for (let minute = 0; minute < 12; minute++) {
      advance(60_000)
      const time = String(Date.now())
      localStorage.setItem(LAST_ACTIVITY_KEY, time)
      act(() => { window.dispatchEvent(new StorageEvent('storage', { key: LAST_ACTIVITY_KEY, newValue: time })) })
    }
    expect(screen.queryByText('¿Sigues ahí?')).toBeNull()
  })

  it('usar un reproductor incrustado (tráiler de YouTube) cuenta como actividad', () => {
    setup()
    // El foco dentro del reproductor: la página no recibe sus eventos.
    const focused = vi.spyOn(document, 'activeElement', 'get').mockReturnValue(document.createElement('iframe'))
    try {
      advance(IDLE_MS + 60_000)
      expect(screen.queryByText('¿Sigues ahí?')).toBeNull()
    } finally {
      focused.mockRestore()
    }
  })

  it('al terminar empieza de cero (cines, carrito y compras en curso) sin cerrar la sesión del Club', async () => {
    const { account } = setup()
    act(() => {
      appStore.getState().setSession({ kind: 'customer', email: 'ana@example.com', displayName: 'Ana', csrfToken: null })
      appStore.getState().setComplexes([{ id: '3', slug: 'andamar', name: 'Andamar', city: 'Veracruz', kind: 'traditional', address: '', timeZone: 'America/Mexico_City', formats: [] }],
        { maxSeatsPerPurchase: 10, scheduleDays: 14, cancelMinutesBefore: 60 })
      appStore.getState().selectComplexes(['3'])
      cartStore.getState().add('3', line)
    })
    expect(appStore.getState().selectedComplexIds).toEqual(['3'])
    sessionStorage.setItem('cp-checkout-s1', '{}')
    sessionStorage.setItem('cp-reloaded', '1')
    advance(IDLE_MS + COUNTDOWN_MS + 1000)
    await act(async () => { await Promise.resolve() })
    expect(account.signOut).not.toHaveBeenCalled()
    expect(appStore.getState().session.kind).toBe('customer')
    expect(appStore.getState().selectedComplexIds).toEqual([])
    expect(cartStore.getState().lines).toHaveLength(0)
    expect(sessionStorage.getItem('cp-checkout-s1')).toBeNull()
    // Lo que no es de la compra se conserva.
    expect(sessionStorage.getItem('cp-reloaded')).toBe('1')
  })

  it('con boletos renueva el apartado mientras el cliente sigue activo', () => {
    const { checkout } = setup()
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

function clockOf(ms: number) {
  const total = Math.ceil(ms / 1000)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}
