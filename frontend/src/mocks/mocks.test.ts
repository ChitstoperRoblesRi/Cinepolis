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
    // Las fechas de toda la cartelera incluyen las de cada película.
    const allDates = await api.catalog.listScreeningDates(null, ['1'])
    expect(allDates).toEqual([...allDates].sort())
    expect(dates.every(day => allDates.includes(day))).toBe(true)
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
    const purchase = await api.checkout.createPurchase({ quoteId: quote.id, customer: { firstName: 'Ana', lastName: 'López', email: 'ana@example.com' }, paymentMethod: 'card', termsAccepted: true }, 'compra-1')
    expect(purchase.totals.totalCents).toBe(quote.totalCents)
    expect(purchase.tickets).toHaveLength(2)
    expect(events.slice(2)).toEqual(['sold', 'sold'])
    expect((await api.checkout.getPurchase(purchase.id)).id).toBe(purchase.id)
    await unsubscribe()
  })

  it('las funciones 3D cobran los lentes del complejo por boleto, aparte del precio', async () => {
    const api = services()
    await api.catalog.bootstrap()
    const dates = await api.catalog.listScreeningDates(null, ['3'])
    const find3d = async () => {
      for (const date of dates) {
        const found = (await api.catalog.listScreenings({ complexIds: ['3'], date })).find(item => item.projection.name === '3D')
        if (found) return found
      }
      throw new Error('El simulador debe tener una función 3D en el complejo 3.')
    }
    const screening = await find3d()
    const prices = await api.checkout.getTicketPrices(screening.id)
    expect(prices[0]).toMatchObject({ extraFeeCents: 500, extraFeeLabel: 'Lentes 3D' })

    const layout = await api.seats.getLayout(screening.layout.id, 1)
    const state = await api.seats.getSeatState(screening.id)
    const free = layout.rows.flatMap(row => row.cells).filter(cell => cell && state.seats[cell.id] === 'available').slice(0, 2).map(cell => cell!.id)
    const hold = await api.checkout.createHold(screening.id, free, 'k3d')
    const quote = await api.checkout.createQuote({
      complexId: '3', holdId: hold.id, promotionId: null, ticketCodeGrant: null, pickup: null, items: [],
      tickets: free.map(seatId => ({ seatId, ticketTypeId: GENERAL_TICKET }))
    })
    expect(quote).toMatchObject({ extraFeeCents: 1000, extraFeeLabel: 'Lentes 3D' })
    expect(quote.totalCents).toBe(quote.subtotalCents + quote.serviceFeeCents + 1000)
    const purchase = await api.checkout.createPurchase({ quoteId: quote.id, customer: { firstName: 'Ana', lastName: 'López', email: 'ana@example.com' }, paymentMethod: 'card', termsAccepted: true }, 'compra-3d')
    expect(purchase.totals).toMatchObject({ extraFeeCents: 1000, totalCents: quote.totalCents })
    expect(purchase.tickets[0]).toMatchObject({ extraCents: 500, extraLabel: 'Lentes 3D' })
  })

  it('promociones de la base: sin cines solo las generales; con cines, también las de esos cines', async () => {
    const api = services()
    const general = await api.content.listPromotions([])
    expect(general.map(item => item.title)).toEqual(['2x1 los martes'])
    expect(general[0]).toMatchObject({ id: '1', tag: '2×1', appliesOnline: false, clubLevel: null, conditions: 'No es acumulable. Válida en taquilla.' })
    const xalapa = await api.content.listPromotions(['1'])
    expect(xalapa.map(item => item.title)).toEqual(['2x1 los martes', 'Combo socio Fan'])
    expect(xalapa[1]).toMatchObject({ tag: 'Precio especial', clubLevel: 'Fan' })
    expect((await api.content.listPromotions(['3'])).map(item => item.title)).toEqual(['2x1 los martes'])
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

  it('un asiento desmarcado se libera al cambiarlo por otro y el apartado se renueva por actividad', async () => {
    const [ana, beto] = [services(), services()]
    const screening = (await ana.catalog.listScreenings({ complexIds: ['3'], date: (await ana.catalog.listScreeningDates('103', ['3'])).at(-1)!, movieId: '103' }))[0]!
    const state = await ana.seats.getSeatState(screening.id)
    const [first, second] = Object.keys(state.seats).filter(id => state.seats[id] === 'available')
    const hold = await ana.checkout.createHold(screening.id, [first!], 'a')
    // Mientras siga apartado, nadie más lo toma.
    expect(await fail(beto.checkout.createHold(screening.id, [first!], 'b'))).toMatchObject({ code: 'SEAT_CONFLICT' })
    // Ana lo cambia por otro: el primero se libera y Beto ya puede tomarlo.
    const moved = await ana.checkout.updateHold(hold.id, [second!])
    expect(moved.seatIds).toEqual([second])
    await expect(beto.checkout.createHold(screening.id, [first!], 'c')).resolves.toMatchObject({ seatIds: [first] })
    // Renovar vuelve a dar el tiempo completo.
    const before = moved.expiresAt.getTime()
    await new Promise(resolve => setTimeout(resolve, 5))
    const renewed = await ana.checkout.renewHold(hold.id)
    expect(renewed.expiresAt.getTime()).toBeGreaterThan(before)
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

  it('el socio acumula puntos al comprar, paga con ellos solo si le alcanzan y se reflejan en su Club', async () => {
    const api = services()
    const { devCode } = await api.account.requestCode('puntos@example.com')
    await api.account.register!({ email: 'puntos@example.com', code: devCode!, username: 'puntos.club', firstName: 'Paz', lastName: 'Puntos', birthDate: '1999-05-05' })
    const start = (await api.club.getMembership())!
    expect(start).toMatchObject({ firstName: 'Paz', levelName: 'Fan', pointsPercent: 5, pointsBalanceCents: 0, nextLevel: { name: 'Fanático', minVisits: 12 }, movements: [] })

    const product = (await api.food.listProducts('1')).find(item => item.available && !item.rules.length)!
    const order = (quantity: number) => api.checkout.createQuote({
      complexId: '1', holdId: null, promotionId: null, ticketCodeGrant: null, pickup: null, tickets: [],
      items: [{ productId: product.id, quantity, choices: [] }]
    })
    const customer = { firstName: 'Paz', lastName: 'Puntos', email: 'puntos@example.com' }

    // Sin saldo: la API responde 409 y la interfaz lo muestra como puntos insuficientes.
    const single = await order(1)
    expect(await fail(api.checkout.createPurchase({ quoteId: single.id, customer, paymentMethod: 'points', termsAccepted: true }, 'p-1'))).toMatchObject({ code: 'INSUFFICIENT_POINTS' })

    // Una compra grande abona el 5 % del subtotal del nivel Fan.
    const big = await order(40)
    const earned = await api.checkout.createPurchase({ quoteId: big.id, customer, paymentMethod: 'card', termsAccepted: true }, 'p-2')
    expect(earned).toMatchObject({ paidWithPoints: false, pointsEarnedCents: Math.round(big.subtotalCents * 5 / 100) })
    const afterEarn = (await api.club.getMembership())!
    expect(afterEarn.pointsBalanceCents).toBe(Math.floor(earned.pointsEarnedCents / 100) * 100)
    expect(afterEarn.movements).toEqual([expect.objectContaining({ purchaseId: earned.id, pointsCents: earned.pointsEarnedCents })])

    // Con saldo suficiente se paga el total con puntos; esa compra no abona.
    const paid = await api.checkout.createPurchase({ quoteId: (await order(1)).id, customer, paymentMethod: 'points', termsAccepted: true }, 'p-3')
    expect(paid).toMatchObject({ paidWithPoints: true, pointsEarnedCents: 0 })
    const afterSpend = (await api.club.getMembership())!
    expect(afterSpend.pointsBalanceCents).toBe(Math.floor((earned.pointsEarnedCents - paid.totals.totalCents) / 100) * 100)
    expect(afterSpend.movements[0]).toMatchObject({ purchaseId: paid.id, pointsCents: -paid.totals.totalCents })

    // Con otra forma de pago, los puntos pagan una parte de los alimentos; lo demás se cobra y abona puntos.
    const balance = afterSpend.pointsBalanceCents
    const mixed = await order(2)
    const part = Math.min(balance, mixed.subtotalCents - 100)
    const split = await api.checkout.createPurchase({ quoteId: mixed.id, customer, paymentMethod: 'card', termsAccepted: true, points: { seatIds: [], foodCents: part } }, 'p-5')
    expect(split).toMatchObject({ paidWithPoints: false, pointsRedeemedCents: part, pointsEarnedCents: Math.round((mixed.subtotalCents - part) * 5 / 100) })
    expect((await api.club.getMembership())!.pointsBalanceCents).toBe(Math.floor((earned.pointsEarnedCents - paid.totals.totalCents - part + split.pointsEarnedCents) / 100) * 100)
    // No se pueden usar más puntos que el importe de los alimentos.
    const tooMuch = await order(1)
    expect(await fail(api.checkout.createPurchase({ quoteId: tooMuch.id, customer, paymentMethod: 'card', termsAccepted: true, points: { seatIds: [], foodCents: tooMuch.subtotalCents + 100 } }, 'p-6')))
      .toMatchObject({ status: 409 })

    // Sin sesión no hay membresía ni pago con puntos.
    await api.account.signOut()
    expect(await api.club.getMembership()).toBeNull()
    expect(await fail(api.checkout.createPurchase({ quoteId: (await order(1)).id, customer, paymentMethod: 'points', termsAccepted: true }, 'p-4'))).toMatchObject({ code: 'INSUFFICIENT_POINTS' })
  })
})
