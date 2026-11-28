import { afterEach, describe, expect, it } from 'vitest'
import { createCinepolisAdapters } from '@/adapters/cinepolis/adapters'
import { GENERAL_TICKET } from '@/adapters/cinepolis/mappers'
import type { ApiError } from '@/shared/lib/errors'
import { createMockTransport } from '.'

const services = () => createCinepolisAdapters(createMockTransport({ baseUrl: '/api/v1', latencyMs: [0, 0], failureRate: 0 }))
const fail = (promise: Promise<unknown>) => promise.then(() => { throw new Error('Debía fallar') }, (error: ApiError) => error)

afterEach(() => sessionStorage.clear())

describe('simulador con el contrato de la API del equipo', () => {
  it('recorre cartelera, sala, apartado, cotización y compra con el adaptador real', async () => {
    const api = services()
    const { complexes } = await api.catalog.bootstrap()
    expect(complexes.map(item => item.name)).toContain('Xalapa Centro')

    const movies = await api.catalog.listMovies({ complexIds: ['1'] })
    expect(movies.length).toBeGreaterThan(3)
    const dates = await api.catalog.listScreeningDates(movies[0]!.id, ['1'])
    const screening = (await api.catalog.listScreenings({ complexIds: ['1'], date: dates.at(-1)!, movieId: movies[0]!.id }))[0]!

    const layout = await api.seats.getLayout(screening.layout.id, 1)
    const state = await api.seats.getSeatState(screening.id)
    const free = layout.rows.flatMap(row => row.cells).filter(cell => cell && state.seats[cell.id] === 'available').slice(0, 2).map(cell => cell!.id)

    const events: string[] = []
    const unsubscribe = await api.seatChannel.subscribe(screening.id, { onEvent: event => events.push(...Object.values(event.changes)), onStatus: () => undefined, onReconnected: () => undefined })
    const hold = await api.checkout.createHold(screening.id, free, 'k1')
    expect(events).toEqual(['held', 'held'])
    expect((await api.seats.getSeatState(screening.id)).seats[free[0]!]).toBe('held')

    const product = (await api.food.listProducts(screening.complexId)).find(item => item.name === 'Palomitas')!
    const quote = await api.checkout.createQuote({
      complexId: screening.complexId, holdId: hold.id, promotionId: null, ticketCodeGrant: null, pickup: null,
      tickets: free.map(seatId => ({ seatId, ticketTypeId: GENERAL_TICKET })),
      items: [{ productId: product.id, quantity: 1, choices: [{ ruleId: product.rules[0]!.id, optionIds: [product.rules[0]!.options[0]!.id] }, { ruleId: product.rules[1]!.id, optionIds: [product.rules[1]!.options[1]!.id] }] }]
    })
    const purchase = await api.checkout.createPurchase({ quoteId: quote.id, customer: { firstName: 'Ana', lastName: 'López', email: 'ana@example.com' }, paymentMethod: 'card' }, 'compra-1')
    expect(purchase.totals.totalCents).toBe(quote.totalCents)
    expect(purchase.tickets).toHaveLength(2)
    expect(events.slice(2)).toEqual(['sold', 'sold'])
    expect((await api.checkout.getPurchase(purchase.id)).id).toBe(purchase.id)
    await unsubscribe()
  })

  it('un asiento apartado por otra conexión choca y se reporta', async () => {
    const [ana, beto] = [services(), services()]
    const screening = (await ana.catalog.listScreenings({ complexIds: ['3'], date: (await ana.catalog.listScreeningDates('103', ['3'])).at(-1)!, movieId: '103' }))[0]!
    const state = await ana.seats.getSeatState(screening.id)
    const seatId = Object.keys(state.seats).find(id => state.seats[id] === 'available')!
    await ana.checkout.createHold(screening.id, [seatId], 'a')
    const error = await fail(beto.checkout.createHold(screening.id, [seatId], 'b'))
    expect(error).toMatchObject({ status: 409, code: 'SEAT_CONFLICT' })
  })

  it('el alta Club gasta el código y no permite repetir correo', async () => {
    const api = services()
    const { devCode } = await api.account.requestCode('nuevo@example.com')
    expect(devCode).toMatch(/^\d{6}$/)
    const session = await api.account.register!({ email: 'nuevo@example.com', code: devCode!, username: 'nuevo.club', firstName: 'Nuevo', lastName: 'Socio', birthDate: '2000-01-01' })
    expect(session).toMatchObject({ kind: 'customer', displayName: 'Nuevo' })
    await api.account.signOut()

    const again = await fail(api.account.register!({ email: 'nuevo@example.com', code: devCode!, username: 'otro', firstName: 'Otro', lastName: 'Socio', birthDate: '2000-01-01' }))
    expect(again).toMatchObject({ status: 409, detail: 'El correo ya tiene una cuenta Club.' })
    expect(await fail(api.account.verifyCode('nuevo@example.com', devCode!))).toMatchObject({ code: 'CLUB_LOGIN_FAILED' })
  })
})
