import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ConfigContext, ServicesContext } from '@/app/services'
import { appStore } from '@/app/stores/app'
import type { AppConfig } from '@/app/config'
import type { Services } from '@/domain/ports'
import type { Session } from '@/domain/models'
import AccountView from './AccountView'

const customer: Session = { kind: 'customer', email: 'ana@example.com', displayName: 'Ana', csrfToken: null }

function setup(withRegister: boolean) {
  const account = {
    getSession: vi.fn(),
    requestCode: vi.fn().mockResolvedValue({ resendAfterSeconds: 60, devCode: null }),
    verifyCode: vi.fn().mockResolvedValue(customer),
    signOut: vi.fn(),
    ...(withRegister ? { register: vi.fn().mockResolvedValue(customer) } : {})
  }
  const services = { mode: 'cinepolis', account, checkout: { listMyPurchases: vi.fn().mockResolvedValue([]) } } as unknown as Services
  const config = { apiMode: 'cinepolis', features: { realtimeSeats: true, onlinePayments: true, accounts: true } } as AppConfig
  const view = render(
    <ConfigContext value={config}>
      <ServicesContext value={services}>
        <QueryClientProvider client={new QueryClient()}>
          <MemoryRouter><AccountView /></MemoryRouter>
        </QueryClientProvider>
      </ServicesContext>
    </ConfigContext>
  )
  return { account, ...view }
}

async function toCodeStep(container: HTMLElement) {
  fireEvent.change(container.querySelector('input[type="email"]')!, { target: { value: 'ana@example.com' } })
  fireEvent.submit(container.querySelector('form')!)
  await waitFor(() => expect(container.querySelector('input[autocomplete="one-time-code"]')).not.toBeNull())
  fireEvent.change(container.querySelector('input[autocomplete="one-time-code"]')!, { target: { value: '123456' } })
}

afterEach(() => {
  cleanup()
  appStore.getState().setSession({ kind: 'guest', email: null, displayName: null, csrfToken: null })
})

describe('alta de socios Club', () => {
  it('sin alta en el backend no ofrece crear cuenta', async () => {
    const { container, account } = setup(false)
    await toCodeStep(container)
    expect(container.textContent).not.toContain('crear mi cuenta Club')
    fireEvent.submit(container.querySelector('form')!)
    await waitFor(() => expect(account.verifyCode).toHaveBeenCalledWith('ana@example.com', '123456'))
  })

  it('pide los datos antes de usar el código y registra con ellos', async () => {
    const { container, account } = setup(true)
    await toCodeStep(container)
    fireEvent.click(container.querySelector('input[type="checkbox"]')!)
    fireEvent.submit(container.querySelector('form')!)
    expect(container.textContent).toContain('Completa tus datos para crear la cuenta.')
    expect(account.register).not.toHaveBeenCalled()

    const fill = (selector: string, value: string) => fireEvent.change(container.querySelector(selector)!, { target: { value } })
    fill('input[autocomplete="username"]', 'ana.club')
    fill('input[autocomplete="given-name"]', 'Ana')
    fill('input[autocomplete="family-name"]', 'López Ruiz')
    fill('input[type="date"]', '1999-05-04')
    fireEvent.submit(container.querySelector('form')!)
    await waitFor(() => expect(account.register).toHaveBeenCalledWith({
      email: 'ana@example.com', code: '123456', username: 'ana.club', firstName: 'Ana', lastName: 'López Ruiz', birthDate: '1999-05-04'
    }))
    expect(account.verifyCode).not.toHaveBeenCalled()
  })
})
