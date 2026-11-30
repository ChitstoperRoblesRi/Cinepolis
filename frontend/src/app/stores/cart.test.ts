import { describe, expect, it } from 'vitest'
import { lineKey, replaceLine, type CartLine } from './cart'

const line = (productId: string, optionIds: string[], quantity = 1): CartLine => {
  const base = { productId, quantity, choices: [{ ruleId: 'r', optionIds }], name: productId, detail: optionIds.join(', '), estimateCents: 5000, requiresTicketCode: true }
  return { ...base, key: lineKey(base) }
}

describe('editar una línea del carrito', () => {
  it('cambia las opciones y conserva el lugar de la línea', () => {
    const lines = [line('palomitas', ['mantequilla']), line('refresco', ['cola'])]
    const edited = line('palomitas', ['caramelo'], 2)
    const result = replaceLine(lines, lines[0]!.key, edited)
    expect(result.map(item => item.detail)).toEqual(['caramelo', 'cola'])
    expect(result[0]).toMatchObject({ quantity: 2, key: lineKey(edited) })
  })

  it('si queda igual a otra línea, las junta sin pasar de 10', () => {
    const lines = [line('palomitas', ['mantequilla'], 4), line('palomitas', ['caramelo'], 8)]
    const result = replaceLine(lines, lines[0]!.key, line('palomitas', ['caramelo'], 4))
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ detail: 'caramelo', quantity: 10 })
  })
})
