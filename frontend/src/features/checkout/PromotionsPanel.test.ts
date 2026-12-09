import { describe, expect, it } from 'vitest'
import type { QuotePromotion } from '@/domain/models'
import { addBlockReason, remainingUses } from './PromotionsPanel'

const promo = (over: Partial<QuotePromotion> = {}): QuotePromotion => ({
  id: '1', title: '2x1', tag: '2×1', description: '', conditions: '', clubLevel: null, appliesTo: 'tickets', seatsPerUse: 2,
  quantity: 0, max: 1, available: 2, status: 'available', reason: null, discountCents: 0, seatIds: [], requiresCode: false, requiresCard: false,
  ...over
})

describe('contador de promociones', () => {
  it('con 2 asientos, el 2x1 se elige una vez aunque el servidor no haya respondido', () => {
    const item = promo()
    expect(addBlockReason(item, [], [item], 'tickets', 2)).toBeNull()
    // Ya elegida una vez (aún sin respuesta): un segundo uso pediría 4 asientos.
    expect(addBlockReason(item, [{ id: '1', quantity: 1 }], [item], 'tickets', 2)).toContain('por lo menos 4 asientos')
  })

  it('no pasa de los disponibles por compra y los cuenta hacia abajo', () => {
    const item = promo({ max: 5 })
    expect(addBlockReason(item, [{ id: '1', quantity: 1 }], [item], 'tickets', 10)).toBeNull()
    expect(addBlockReason(item, [{ id: '1', quantity: 2 }], [item], 'tickets', 10)).toBe('Puedes elegir esta promoción hasta 2 veces en esta compra.')
    expect([0, 1, 2].map(chosen => remainingUses(item, chosen))).toEqual([2, 1, 0])
    expect(remainingUses(promo({ available: null }), 1)).toBeNull()
  })

  it('cuenta los asientos que ya toman otras promociones elegidas', () => {
    const other = promo({ id: '2', seatsPerUse: 1, available: null, max: 3 })
    const item = promo({ available: null, max: 2 })
    expect(addBlockReason(item, [{ id: '2', quantity: 2 }], [item, other], 'tickets', 3)).toContain('por lo menos 4 asientos')
  })

  it('una bloqueada da su motivo', () => {
    expect(addBlockReason(promo({ status: 'blocked', reason: 'Solo socios.' }), [], [], 'tickets', 4)).toBe('Solo socios.')
  })
})
