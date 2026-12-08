import { describe, expect, it } from 'vitest'
import { favoriteComplexesFirst, favoritesFirst } from './favoriteComplexes'

const complex = (id: string) => ({ id })

describe('cines favoritos primero', () => {
  it('las ciudades con favoritos van al inicio y, en cada una, sus favoritos antes que los demás', () => {
    const cities: [string, { id: string }[]][] = [
      ['Xalapa', [complex('x1'), complex('x2')]],
      ['Leonida', [complex('vice-city')]],
      ['Coatzacoalcos', [complex('acaya'), complex('el-dorado')]],
      ['Veracruz', [complex('v1')]]
    ]
    const ordered = favoritesFirst(cities, new Set(['vice-city', 'el-dorado']))
    expect(ordered.map(([city, list]) => `${city}: ${list.map(item => item.id).join(', ')}`)).toEqual([
      'Coatzacoalcos: el-dorado, acaya',
      'Leonida: vice-city',
      'Xalapa: x1, x2',
      'Veracruz: v1'
    ])
  })

  it('sin favoritos no cambia nada', () => {
    const cities: [string, { id: string }[]][] = [['Xalapa', [complex('x1')]], ['Coatzacoalcos', [complex('acaya')]]]
    expect(favoritesFirst(cities, new Set())).toBe(cities)
    expect(favoriteComplexesFirst([complex('a'), complex('b')], new Set(['b'])).map(item => item.id)).toEqual(['b', 'a'])
  })
})
