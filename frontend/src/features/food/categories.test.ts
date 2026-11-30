import { describe, expect, it } from 'vitest'
import { inCategories } from './selection'

describe('categorías excluidas', () => {
  it('reconoce la categoría por código o por nombre, sin importar acentos ni mayúsculas', () => {
    expect(inCategories({ code: 'promocionales', name: 'Promocionales' }, ['promocionales'])).toBe(true)
    // La API del equipo usa el id numérico como código.
    expect(inCategories({ code: '7', name: 'PROMOCIONALES' }, ['promocionales'])).toBe(true)
    expect(inCategories({ code: '3', name: 'Dulces' }, ['promocionales'])).toBe(false)
  })
})
