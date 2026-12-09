import { afterEach, describe, expect, it } from 'vitest'
import { createRef } from 'react'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { ConfigContext } from '@/app/services'
import type { AppConfig } from '@/app/config'
import type { Customer, Quote } from '@/domain/models'
import { clearMemberData, memberData, updateMemberData } from '@/features/account/memberData'
import PaymentForm, { type PaymentFormHandle, type PointsInfo } from './PaymentForm'

function renderForm(apiMode: AppConfig['apiMode'], points: PointsInfo | null = null, member?: Customer) {
  const config = { apiMode, features: { realtimeSeats: true, onlinePayments: true, accounts: true } } as AppConfig
  const ref = createRef<PaymentFormHandle>()
  const ui = render(
    <ConfigContext value={config}>
      <MemoryRouter>
        <PaymentForm ref={ref} initialEmail="ana@example.com" points={points} member={member} />
      </MemoryRouter>
    </ConfigContext>
  )
  return { ...ui, ref }
}

/** Dos boletos 3D de $80 con $5 de lentes, alimentos por $120 y $20 de cargo por servicio. */
const quote = {
  id: 'q1', discountCents: 0, serviceFeeCents: 2000, extraFeeCents: 1000, extraFeeLabel: 'Lentes 3D', subtotalCents: 28000, totalCents: 31000,
  promotions: [], foodDiscountCents: 0, promotionsConflict: false, codes: [], cardLast4: null, expiresAt: new Date(),
  lines: [
    { kind: 'ticket', description: 'General', detail: 'Asiento F5', quantity: 1, unitCents: 8000, totalCents: 8000, seatId: 'a1', extraCents: 500, serviceFeeCents: 1000 },
    { kind: 'ticket', description: 'General', detail: 'Asiento F6', quantity: 1, unitCents: 8000, totalCents: 8000, seatId: 'a2', extraCents: 500, serviceFeeCents: 1000 },
    { kind: 'product', description: 'Palomitas', detail: '', quantity: 1, unitCents: 12000, totalCents: 12000 }
  ]
} as Quote

function fillAndSubmit(ref: React.RefObject<PaymentFormHandle | null>) {
  fireEvent.change(document.querySelector('input[autocomplete="given-name"]')!, { target: { value: 'Ana' } })
  fireEvent.change(document.querySelector('input[autocomplete="family-name"]')!, { target: { value: 'López' } })
  fireEvent.click(screen.getByRole('checkbox', { name: /Acepto/ }))
  return ref.current!.submit()
}

const radios = (container: HTMLElement) => [...container.querySelectorAll<HTMLInputElement>('input[type="radio"]')].map(input => input.value)

const member = { firstName: 'Ana', lastName: 'López Pérez', email: 'club@example.com' }
const otherMember = 'otro@example.com'

afterEach(() => {
  cleanup()
  clearMemberData(member.email)
  clearMemberData(otherMember)
})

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
    const errors = () => [...container.querySelectorAll('small[id$="nombre-error"]')].map(item => item.textContent).filter(Boolean)
    expect(errors()).toEqual([])

    fireEvent.blur(container.querySelector('input[autocomplete="given-name"]')!)
    expect(errors()).toEqual(['Escribe tu nombre.'])
  })

  it('carga los datos del socio como solo lectura y exige la casilla en cada intento', () => {
    const { ref } = renderForm('cinepolis', null, member)
    expect(screen.getAllByRole<HTMLInputElement>('textbox').map(input => [input.value, input.readOnly]))
      .toEqual([['Ana', true], ['López Pérez', true], ['club@example.com', true]])
    const checkbox = screen.getByRole<HTMLInputElement>('checkbox', { name: /Acepto/ })
    expect(ref.current!.submit()).toBeNull()
    fireEvent.click(checkbox)
    expect(ref.current!.submit()).toMatchObject({ customer: member, termsAccepted: true })
    fireEvent.click(checkbox)
    expect(ref.current!.submit()).toBeNull()
  })

  it('con puntos paga boletos completos por separado y una parte de los alimentos; lo demás, con tarjeta', () => {
    const { ref } = renderForm('mock', { balanceCents: 15000, quote })
    // Cada boleto cuesta 95 puntos con lentes y servicio.
    fireEvent.click(screen.getByRole('checkbox', { name: /Asiento F5/ }))
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: /Asiento F6/ }).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Usar el máximo' }))
    expect(screen.getByLabelText<HTMLInputElement>('Puntos para tus alimentos').value).toBe('55')
    expect(screen.getByRole('status').textContent).toContain('Con tarjeta: $160')
    expect(fillAndSubmit(ref)).toMatchObject({ method: 'card', points: { seatIds: ['a1'], foodCents: 5500 } })
  })

  it('agrupa un 2×1 y sus dos cargos de servicio y lentes en una selección', () => {
    const discounted: Quote = {
      ...quote, totalCents: 23000, discountCents: 8000,
      lines: [quote.lines[0]!, { ...quote.lines[1]!, discountCents: 8000 }, quote.lines[2]!],
      promotions: [{ id: '2x1', title: '2×1 del Club', tag: '', description: '', conditions: '', clubLevel: null,
        appliesTo: 'tickets', status: 'applied', reason: null, discountCents: 8000, seatIds: ['a1', 'a2'],
        seatsPerUse: 2, quantity: 1, max: 1, available: null, requiresCode: false, requiresCard: false }]
    }
    const { ref } = renderForm('cinepolis', { balanceCents: 15000, quote: discounted })
    const group = screen.getByRole('checkbox', { name: /2×1 del Club.*Asiento F5 y Asiento F6.*110 puntos/ })
    expect(screen.getAllByRole('checkbox', { name: /Asiento/ })).toEqual([group])
    fireEvent.click(group)
    expect(screen.getByRole('status').textContent).toContain('Con tarjeta: $120')
    expect(fillAndSubmit(ref)).toMatchObject({ method: 'card', points: { seatIds: ['a1', 'a2'], foodCents: 0 } })
  })

  it('cambia entre tarjetas del socio y sólo transmite la terminación', () => {
    const cards = [
      { id: 'uno', alias: 'Personal', brand: 'Visa', last4: '1111', expires: '04/30' },
      { id: 'dos', alias: 'Otra', brand: 'Mastercard', last4: '2222', expires: '06/31' }
    ]
    updateMemberData(member.email, () => ({ cards }))
    updateMemberData(otherMember, () => ({ cards: [{ ...cards[0]!, alias: 'Ajena', id: 'ajena' }] }))
    const { ref } = renderForm('cinepolis', null, member)
    const picker = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Tarjeta para el pago' })
    expect(picker.value).toBe('uno')
    expect(within(picker).queryByRole('option', { name: /Ajena/ })).toBeNull()
    fireEvent.change(picker, { target: { value: 'dos' } })
    fireEvent.click(screen.getByRole('checkbox', { name: /Acepto/ }))
    expect(ref.current!.submit()).toEqual({ customer: member, method: 'card', termsAccepted: true, points: null, cardLast4: '2222' })
  })

  it('da formato y limita los datos de una tarjeta nueva para esta compra', () => {
    const { ref } = renderForm('cinepolis', null, member)
    const picker = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Tarjeta para el pago' })
    fireEvent.change(picker, { target: { value: 'new' } })
    fireEvent.click(screen.getByRole('checkbox', { name: /Acepto/ }))
    expect(ref.current!.submit()).toBeNull()
    const card = screen.getByLabelText<HTMLInputElement>('Número de tarjeta')
    const expiry = screen.getByLabelText<HTMLInputElement>('Vencimiento (MM/AA)')
    fireEvent.change(card, { target: { value: '4111-1111-1111-1111-23456' } })
    expect(card.value).toBe('4111 1111 1111 1111 234')
    fireEvent.change(expiry, { target: { value: '123456' } })
    expect(expiry.value).toBe('12/34')
    fireEvent.click(screen.getByRole('button', { name: 'Usar tarjeta' }))
    expect(ref.current!.submit()).toMatchObject({ method: 'card', cardLast4: '1234' })
    expect(memberData(member.email).cards).toEqual([])
  })

  it('si los puntos cubren todo, la compra se paga solo con puntos', () => {
    const foodOnly: Quote = { ...quote, serviceFeeCents: 0, extraFeeCents: 0, subtotalCents: 12000, totalCents: 12000, lines: quote.lines.slice(2) }
    const { ref } = renderForm('mock', { balanceCents: 50000, quote: foodOnly })
    fireEvent.click(screen.getByRole('button', { name: 'Usar el máximo' }))
    expect(screen.getByRole('status').textContent).toContain('Toda la compra se paga con puntos.')
    expect(screen.queryByText('Método de pago')).toBeNull()
    expect(fillAndSubmit(ref)).toMatchObject({ method: 'points', points: null })
  })
})
