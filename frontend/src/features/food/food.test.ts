import { beforeEach, describe, expect, it } from 'vitest'
import type { Product } from '@/domain/models'
import { createCartStore, type CartLine, type CartState } from '@/app/stores/cart'
import { changeChoices, defaultChoices, describe as describeChoices, estimateCents, fitChoices, fromPriceCents, isComplete, maxFor, ruleProblem, toSelection } from './selection'

const option = (id: string, extraCents = 0, isDefault = false, available = true) => ({ id, name: id, extraCents, isDefault, available })

const popcorn: Product = {
  id: 'p-palomitas', name: 'Palomitas', description: '', category: { code: 'palomitas', name: 'Palomitas' },
  structure: 'compound', basePriceCents: 5900, available: true, requiresTicketCode: true,
  rules: [
    { id: 'tamano', title: 'Tamaño', kind: 'size', min: 1, max: 1, allowSplit: false,
      options: [option('chicas'), option('medianas', 1500, true), option('grandes', 3000)] },
    { id: 'sabor', title: 'Sabor', kind: 'flavor', min: 1, max: 2, allowSplit: true,
      options: [option('mantequilla', 0, true), option('caramelo', 1000), option('queso', 1000, false, false)] },
    { id: 'extras', title: 'Extras', kind: 'extra', min: 0, max: 2, allowSplit: false,
      options: [option('mantequilla-extra', 1000), option('chile', 800)] }
  ]
}

describe('personalización de productos', () => {
  it('parte de las opciones predeterminadas disponibles', () => {
    expect(defaultChoices(popcorn)).toEqual({ tamano: ['medianas'], sabor: ['mantequilla'], extras: [] })
  })

  it('explica qué falta o qué sobra', () => {
    expect(ruleProblem(popcorn.rules[0]!, [])).toBe('Elige una opción.')
    expect(ruleProblem(popcorn.rules[1]!, ['mantequilla', 'caramelo', 'queso'])).toBe('Elige como máximo 2.')
    expect(isComplete(popcorn, { tamano: [], sabor: ['mantequilla'] })).toBe(false)
    expect(isComplete(popcorn, defaultChoices(popcorn))).toBe(true)
    // Si todas las opciones obligatorias cuestan extra, se elige la más barata para no dejar la regla vacía.
    const allExtra = { ...popcorn, rules: popcorn.rules.map(rule => ({ ...rule, options: rule.options.map((option, i) => ({ ...option, isDefault: false, extraCents: 500 * (rule.options.length - i) })) })) }
    expect(isComplete(allExtra, defaultChoices(allExtra))).toBe(true)
  })

  it('«Desde» es la combinación válida más barata, aunque la portada sea $0', () => {
    // M&M's®: portada en $0 y el sabor obligatorio cuesta $40.
    const mms: Product = { ...popcorn, id: 'mms', basePriceCents: 0, rules: [
      { id: 'sabor', title: 'Elige el sabor', kind: 'size', min: 1, max: 1, allowSplit: false, options: [option('cacahuate', 4000), option('chocolate', 4000)] }
    ] }
    expect(fromPriceCents(mms)).toBe(4000)
    // Con opciones sin costo, el precio es la portada; los extras opcionales no cuentan.
    expect(fromPriceCents(popcorn)).toBe(5900)
  })

  it('al repartir sabores no cobra el extra del sabor (igual que el servidor)', () => {
    expect(estimateCents(popcorn, { tamano: ['medianas'], sabor: ['caramelo'], extras: [] })).toBe(5900 + 1500 + 1000)
    expect(estimateCents(popcorn, { tamano: ['medianas'], sabor: ['mantequilla', 'caramelo'], extras: ['chile'] })).toBe(5900 + 1500 + 800)
  })

  it('describe la selección y la convierte a identificadores', () => {
    const choices = { tamano: ['grandes'], sabor: ['mantequilla', 'caramelo'], extras: [] }
    expect(describeChoices(popcorn, choices)).toBe('grandes · mantequilla y caramelo (mitad y mitad)')
    expect(toSelection(popcorn, choices, 2)).toEqual({
      productId: 'p-palomitas', quantity: 2,
      choices: [{ ruleId: 'tamano', optionIds: ['grandes'] }, { ruleId: 'sabor', optionIds: ['mantequilla', 'caramelo'] }, { ruleId: 'extras', optionIds: [] }]
    })
  })
})

describe('carrito de dulcería', () => {
  const line = (productId: string): Omit<CartLine, 'key'> => ({
    productId, quantity: 1, choices: [], name: productId, detail: '', estimateCents: 4500, requiresTicketCode: false
  })

  /** Carrito nuevo; cada lectura toma el estado actual. */
  function cartStore() {
    const store = createCartStore()
    return new Proxy({} as CartState, { get: (_, key) => store.getState()[key as keyof CartState] })
  }

  beforeEach(() => {
    sessionStorage.clear()
  })

  it('junta líneas iguales y limita la cantidad', () => {
    const cart = cartStore()
    for (let i = 0; i < 12; i++) cart.add('c-1', line('refresco'))
    expect(cart.lines).toHaveLength(1)
    expect(cart.count).toBe(10)
  })

  it('pertenece a un solo complejo: cambiarlo vacía el carrito y el folio validado', () => {
    const cart = cartStore()
    cart.add('c-1', line('refresco'))
    cart.setGrant({ grant: 'g', ticketCode: 'CIN-AAAA-BBBB-CCCC', complexId: 'c-1', movieTitle: 'X', startsAt: new Date(), endsAt: new Date() })
    expect(cart.canAdd('c-2')).toBe(false)
    cart.add('c-2', line('agua'))
    expect(cart.lines.map(item => item.productId)).toEqual(['agua'])
    expect(cart.grant).toBeNull()
  })

  it('la cantidad cero quita la línea', () => {
    const cart = cartStore()
    cart.add('c-1', line('agua'))
    cart.setQuantity(cart.lines[0]!.key, 0)
    expect(cart.lines).toEqual([])
  })
})

describe('límite de opciones según otra elección', () => {
  const option = (id: string, extraCents = 0) => ({ id, name: id, extraCents, isDefault: false, available: true })
  const product: Product = {
    id: 'p', name: 'Palomitas', description: '', category: { code: 'c', name: 'Clásicos' }, structure: 'compound', basePriceCents: 10000,
    available: true, requiresTicketCode: false,
    rules: [
      { id: 'tam', title: 'Tamaño', kind: 'size', min: 1, max: 1, allowSplit: false, options: [option('jumbo'), option('llevar')] },
      { id: 'sab', title: 'Sabor', kind: 'flavor', min: 1, max: 4, allowSplit: false, chargeHighest: true, maxByOption: { jumbo: 2, llevar: 4 },
        options: [option('a'), option('b', 1500), option('c', 1000), option('d')] }
    ]
  }
  it('baja el máximo con el tamaño y recorta lo que sobra', () => {
    const rule = product.rules[1]!
    expect(maxFor(product, rule, { tam: ['llevar'], sab: [] })).toBe(4)
    expect(maxFor(product, rule, { tam: ['jumbo'], sab: [] })).toBe(2)
    expect(isComplete(product, { tam: ['jumbo'], sab: ['a', 'b', 'c'] })).toBe(false)
    expect(fitChoices(product, { tam: ['jumbo'], sab: ['a', 'b', 'c'] })).toEqual({ tam: ['jumbo'], sab: ['a', 'b'] })
  })
  it('cobra solo el sabor más caro', () => {
    expect(estimateCents(product, { tam: ['llevar'], sab: ['b', 'c'] })).toBe(11500)
  })
  it.each([['jumbo', 'llevar'], ['llevar', 'jumbo']])('al cambiar de %s a %s vuelve solo a mantequilla', (from, to) => {
    const flavor = { ...product.rules[1]!, options: [...product.rules[1]!.options, option('mantequilla')] }
    const combo = { ...product, rules: [product.rules[0]!, flavor,
      { ...flavor, id: 'otra', maxByOption: { jumbo2: 2 }, options: [option('queso')] }] }
    const before = { tam: [from], sab: ['b', 'c'], otra: ['queso'] }
    expect(changeChoices(combo, before, combo.rules[0]!, [to])).toEqual({ tam: [to], sab: ['mantequilla'], otra: ['queso'] })
    expect(changeChoices(combo, before, combo.rules[0]!, [from])).toEqual(before)
  })
  it('si la mantequilla se agotó exige una nueva selección y no añade un sabor con recargo', () => {
    const combo = { ...product, rules: [product.rules[0]!, { ...product.rules[1]!, options: [
      { ...option('mantequilla'), available: false }, option('caramelo', 1000)] }] }
    const changed = changeChoices(combo, { tam: ['llevar'], sab: ['caramelo'] }, combo.rules[0]!, ['jumbo'])
    expect(changed.sab).toEqual([])
    expect(isComplete(combo, changed)).toBe(false)
    expect(isComplete(combo, { ...changed, sab: ['mantequilla'] })).toBe(false)
  })
})
