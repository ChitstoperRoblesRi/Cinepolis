import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ConfigContext, ServicesContext } from '@/app/services'
import { appStore } from '@/app/stores/app'
import { ApiError } from '@/shared/lib/errors'
import type { AppConfig } from '@/app/config'
import type { Services } from '@/domain/ports'
import type { ClubMembership, Session } from '@/domain/models'
import AccountView from './AccountView'
import { memberData, memberDataStore, updateMemberData } from './memberData'

const customer: Session = { kind: 'customer', email: 'ana@example.com', displayName: 'Ana', csrfToken: null }
const clubMember: ClubMembership = {
  memberNumber: '1000000000000004', username: 'ana.club', email: 'ana@example.com', firstName: 'Ana', lastName: 'López',
  levelName: 'Fan', pointsPercent: 5, visits: 0, nextLevel: null, pointsBalanceCents: 0, pointsExpireOn: null, movements: []
}

function setup(
  register = vi.fn().mockResolvedValue(customer),
  checkCode = vi.fn().mockResolvedValue({ hasAccount: false }),
  membership: ClubMembership | null = null,
  listMemberBenefits?: Services['club']['listMemberBenefits']
) {
  const account = {
    getSession: vi.fn(),
    requestCode: vi.fn().mockResolvedValue({ resendAfterSeconds: 60, devCode: null }),
    verifyCode: vi.fn().mockResolvedValue(customer),
    checkCode,
    register,
    linkCard: vi.fn().mockResolvedValue(customer),
    signOut: vi.fn()
  }
  const club = { getMembership: vi.fn().mockResolvedValue(membership), getProgram: vi.fn(), listMemberBenefits }
  const services = { mode: 'cinepolis', account, club, checkout: { listMyPurchases: vi.fn().mockResolvedValue([]) } } as unknown as Services
  const config = { apiMode: 'cinepolis', features: { realtimeSeats: true, onlinePayments: true, accounts: true } } as AppConfig
  render(
    <ConfigContext value={config}>
      <ServicesContext value={services}>
        <QueryClientProvider client={new QueryClient()}>
          <MemoryRouter initialEntries={[membership ? '/mi-cuenta/informacion' : '/mi-cuenta']}>
            <Routes><Route path="/mi-cuenta/:seccion?" element={<AccountView />} /></Routes>
          </MemoryRouter>
        </QueryClientProvider>
      </ServicesContext>
    </ConfigContext>
  )
  return account
}

const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

async function emailAndCode(option: string) {
  click(option)
  type('Correo electrónico *', 'ana@example.com')
  click('Enviar código')
  await screen.findByLabelText('Código')
  type('Código', '123456')
}

function fillDigital() {
  type('Nombre *', 'Ana')
  type('Apellido(s) *', 'López Ruiz')
  type('Fecha de nacimiento *', '1999-05-04')
  fireEvent.click(screen.getByRole('radio', { name: 'Mujer' }))
  type('Código postal *', '91000')
  type('Número celular a 10 dígitos *', '228 123 4567')
}

afterEach(() => {
  cleanup()
  appStore.getState().setSession({ kind: 'guest', email: null, displayName: null, csrfToken: null })
  memberDataStore.setState({}, true)
})

describe('acceso al Club', () => {
  it('explica cuando el servidor no puede enviar el código por correo', async () => {
    const account = setup()
    account.requestCode.mockRejectedValueOnce(new ApiError({ status: 503, code: 'SERVICE_UNAVAILABLE' }))
    click('Crea tu cuenta')
    type('Correo electrónico *', 'ana@example.com')
    click('Enviar código')
    expect((await screen.findByRole('alert')).textContent).toContain('El envío del código por correo no está disponible')
    expect(screen.queryByLabelText('Código')).toBeNull()
  })

  it('aplica el tiempo de espera del servidor al solicitar otro código para el mismo correo', async () => {
    const account = setup()
    account.requestCode.mockRejectedValueOnce(new ApiError({ status: 429, code: 'RATE_LIMITED', retryAfterSeconds: 45 }))
    click('Crea tu cuenta')
    type('Correo electrónico *', 'ana@example.com')
    click('Enviar código')
    expect((await screen.findByRole<HTMLButtonElement>('button', { name: 'Enviar código en 45 s' })).disabled).toBe(true)
    expect(screen.getByRole('alert').textContent).toContain('Alcanzaste el límite de solicitudes de código')
    type('Correo electrónico *', 'otro@example.com')
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Enviar código' }).disabled).toBe(false)
  })

  it('inicia sesión con correo y código', async () => {
    const account = setup()
    await emailAndCode('Inicia sesión')
    click('Entrar')
    await waitFor(() => expect(account.verifyCode).toHaveBeenCalledWith('ana@example.com', '123456'))
    expect(appStore.getState().session.kind).toBe('customer')
  })

  it('crea la tarjeta digital: código, elección y datos; el código se usa hasta el final', async () => {
    const account = setup()
    await emailAndCode('Crea tu cuenta')
    click('Continuar')
    fireEvent.click(await screen.findByRole('button', { name: /Obtener tarjeta digital/ }))
    expect(screen.getByText('ana@example.com')).toBeTruthy()
    click('Crear cuenta')
    expect(screen.getByRole('alert').textContent).toBe('Completa los campos obligatorios (*).')
    expect(account.register).not.toHaveBeenCalled()

    fillDigital()
    click('Crear cuenta')
    await waitFor(() => expect(account.register).toHaveBeenCalledWith({
      email: 'ana@example.com', code: '123456', firstName: 'Ana', lastName: 'López Ruiz', birthDate: '1999-05-04',
      gender: 'Mujer', postalCode: '91000', phone: '2281234567'
    }))
    expect(account.verifyCode).not.toHaveBeenCalled()
    // Los perfiles antiguos pueden leer los datos de registro desde el navegador.
    expect(memberData('ana@example.com').extras).toEqual({ gender: 'Mujer', postalCode: '91000', phone: '2281234567' })
  })

  it('con el código vencido regresa a pedirlo sin perder los datos', async () => {
    const register = vi.fn()
      .mockRejectedValueOnce(new ApiError({ status: 401, code: 'OTP_INVALID' }))
      .mockResolvedValueOnce(customer)
    setup(register)
    await emailAndCode('Crea tu cuenta')
    click('Continuar')
    fireEvent.click(await screen.findByRole('button', { name: /Obtener tarjeta digital/ }))
    fillDigital()
    click('Crear cuenta')
    expect(await screen.findByLabelText('Código')).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toContain('El código no es correcto o ya venció')

    type('Código', '654321')
    click('Continuar')
    fireEvent.click(await screen.findByRole('button', { name: /Obtener tarjeta digital/ }))
    expect(screen.getByLabelText<HTMLInputElement>('Nombre *').value).toBe('Ana')
    click('Crear cuenta')
    await waitFor(() => expect(register).toHaveBeenLastCalledWith(expect.objectContaining({ code: '654321', postalCode: '91000' })))
  })

  it('comprueba el código al escribirlo: si es incorrecto no avanza', async () => {
    const checkCode = vi.fn()
      .mockRejectedValueOnce(new ApiError({ status: 401, code: 'OTP_INVALID' }))
      .mockResolvedValueOnce({ hasAccount: false })
    const account = setup(undefined, checkCode)
    await emailAndCode('Crea tu cuenta')
    click('Continuar')
    expect((await screen.findByRole('alert')).textContent).toContain('El código no es correcto o ya venció')
    expect(screen.getByLabelText('Código')).toBeTruthy()
    type('Código', '654321')
    click('Continuar')
    expect(await screen.findByRole('button', { name: /Obtener tarjeta digital/ })).toBeTruthy()
    expect(checkCode).toHaveBeenLastCalledWith('ana@example.com', '654321')
    expect(account.register).not.toHaveBeenCalled()
  })

  it('si el correo ya es socio, ofrece entrar con el mismo código', async () => {
    const account = setup(undefined, vi.fn().mockResolvedValue({ hasAccount: true }))
    await emailAndCode('Crea tu cuenta')
    click('Continuar')
    expect((await screen.findByRole('alert')).textContent).toBe('Este correo ya tiene una cuenta Club.')
    click('Entrar con este código')
    await waitFor(() => expect(account.verifyCode).toHaveBeenCalledWith('ana@example.com', '123456'))
  })

  it('vincula una tarjeta física', async () => {
    const account = setup()
    await emailAndCode('Vincular cuenta')
    click('Continuar')
    await screen.findByLabelText('Número de tarjeta *')
    type('Número de tarjeta *', '1234 5678 9012 3456')
    type('Nombre *', 'Ana')
    type('Apellido(s) *', 'López')
    type('Fecha de nacimiento *', '1999-05-04')
    click('Vincular tarjeta')
    await waitFor(() => expect(account.linkCard).toHaveBeenCalledWith({
      email: 'ana@example.com', code: '123456', cardNumber: '1234567890123456', firstName: 'Ana', lastName: 'López', birthDate: '1999-05-04'
    }))
  })
})

it('muestra los datos personales del Club y usa el respaldo para los campos ausentes', async () => {
  appStore.getState().setSession(customer)
  updateMemberData(customer.email!, () => ({
    extras: { gender: 'Prefiero no responder', postalCode: '91000', phone: '2281234567' }
  }))
  setup(undefined, undefined, { ...clubMember, gender: 'Mujer', postalCode: null })

  expect(await screen.findByText('Mujer')).toBeTruthy()
  expect(screen.getByText('91000')).toBeTruthy()
  expect(screen.getByText('2281234567')).toBeTruthy()
  expect(screen.queryByText('Prefiero no responder')).toBeNull()
})

it('muestra los beneficios y condiciones que corresponden al socio autenticado', async () => {
  appStore.getState().setSession(customer)
  const listBenefits = vi.fn().mockResolvedValue([
    { code: 'martes', name: 'Martes 2×1', conditions: 'Compra y función el mismo martes.', requiresClubAccount: true }
  ])
  setup(undefined, undefined, clubMember, listBenefits)
  fireEvent.click(screen.getByRole('link', { name: 'Club Cinépolis' }))

  expect(await screen.findByRole('heading', { name: 'Beneficios de tu cuenta' })).toBeTruthy()
  expect(screen.getByText('Martes 2×1')).toBeTruthy()
  expect(screen.getByText('Compra y función el mismo martes.')).toBeTruthy()
})

it('conserva la vista de Club si la API aún no ofrece los beneficios del socio', async () => {
  appStore.getState().setSession(customer)
  const listBenefits = vi.fn().mockRejectedValue(new ApiError({ status: 404, code: 'NOT_FOUND' }))
  setup(undefined, undefined, clubMember, listBenefits)
  fireEvent.click(screen.getByRole('link', { name: 'Club Cinépolis' }))

  expect(await screen.findByRole('button', { name: 'Ver historial de movimientos' })).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Conoce los beneficios del Club' })).toBeTruthy()
  expect(screen.queryByRole('heading', { name: 'Beneficios de tu cuenta' })).toBeNull()
})
