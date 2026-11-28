import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { ConfigContext } from '@/app/services'
import type { AppConfig } from '@/app/config'
import PaymentForm from './PaymentForm'

function renderForm(apiMode: AppConfig['apiMode']) {
  const config = { apiMode, features: { realtimeSeats: true, onlinePayments: true, accounts: true } } as AppConfig
  return render(
    <ConfigContext value={config}>
      <MemoryRouter>
        <PaymentForm initialEmail={null} />
      </MemoryRouter>
    </ConfigContext>
  )
}

const radios = (container: HTMLElement) => [...container.querySelectorAll<HTMLInputElement>('input[type="radio"]')].map(input => input.value)

afterEach(cleanup)

describe('formulario de pago', () => {
  it('un solo método de pago, sin opciones de prueba', () => {
    for (const mode of ['mock', 'cinepolis'] as const) {
      const { container, unmount } = renderForm(mode)
      expect(container.textContent).not.toMatch(/Aprobar|Rechazar/)
      expect(radios(container)).toEqual(['card'])
      unmount()
    }
  })

  it('el simulador y la API del equipo avisan que no hay cobro', () => {
    expect(renderForm('mock').container.textContent).toContain('Simulación: al confirmar se registra la compra en este navegador, sin cobro.')
    cleanup()
    expect(renderForm('cinepolis').container.textContent).toContain('Pago real pendiente de integrar')
  })

  it('marca los obligatorios desde el inicio y muestra cada error al salir de su campo', () => {
    const { container } = renderForm('mock')
    expect(container.textContent).toContain('Todos los campos son obligatorios')
    expect(container.querySelectorAll('input[required]')).toHaveLength(4)
    const errors = () => [...container.querySelectorAll('.field-error')].map(item => item.textContent).filter(Boolean)
    expect(errors()).toEqual([])

    fireEvent.blur(container.querySelector('input[autocomplete="given-name"]')!)
    expect(errors()).toEqual(['Escribe tu nombre.'])
  })
})
