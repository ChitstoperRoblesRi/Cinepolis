import { describe, expect, it } from 'vitest'
import { mergeCatalogs } from './browse'
import type { Product } from '@/domain/models'

const product = (id: string, priceCents: number, available = true): Product => ({
  id, name: `Producto ${id}`, description: '', category: { code: 'c', name: 'Combos' }, structure: 'simple',
  basePriceCents: priceCents, available, requiresTicketCode: false, rules: []
})

describe('menú de todos los cines', () => {
  it('muestra cada producto una vez con el precio más bajo donde se puede comprar', () => {
    const { products, offeredBy } = mergeCatalogs([
      { complexId: '1', products: [product('a', 9000), product('b', 5000, false)] },
      { complexId: '2', products: [product('a', 8500), product('b', 6000)] },
      { complexId: '3', products: [product('a', 7000, false)] }
    ])
    expect(products.map(item => [item.id, item.basePriceCents, item.available])).toEqual([['a', 8500, true], ['b', 6000, true]])
    expect(offeredBy).toEqual({ a: ['1', '2'], b: ['2'] })
  })

  it('un producto agotado en todos los cines queda agotado y sin cines', () => {
    const { products, offeredBy } = mergeCatalogs([{ complexId: '1', products: [product('a', 9000, false)] }])
    expect(products[0]!.available).toBe(false)
    expect(offeredBy.a).toBeUndefined()
  })
})
