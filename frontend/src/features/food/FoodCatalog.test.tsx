import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
import type { Product } from '@/domain/models'
import FoodCatalog from './FoodCatalog'

const products: Product[] = []
vi.mock('@/app/queries', () => ({
  useProducts: () => ({ data: products, isPending: false }),
  // Todos los productos están en el menú de los dos cines (menú clásico).
  useProductsIn: () => ({ products, isPending: false, offeredBy: {}, listedBy: Object.fromEntries(products.map(item => [item.id, 2])) })
}))
afterEach(cleanup)

it('muestra agotados en Clásicos y conserva el filtro de tarjetas agotadas para Combos', () => {
  const individual: Product = {
    id: '1', name: 'Palomitas', category: { code: '2', name: 'Clásicos' }, structure: 'combo',
    description: '', basePriceCents: 10000, available: true, requiresTicketCode: false,
    rules: [{ id: 'sabor', title: 'Sabor', kind: 'flavor', min: 1, max: 1, allowSplit: false,
      options: ['Mantequilla', 'Caramelo'].map((name, i) =>
        ({ id: String(i), name, available: i === 0, isDefault: false, extraCents: 0 })) }]
  }
  const comboCategory = { code: '3', name: 'Combos' }
  products.splice(0, products.length, individual, { ...individual, id: '2', name: 'Combo Cuates', category: comboCategory },
    { ...individual, id: '3', name: 'Combo Nachos', available: false, category: comboCategory },
    { ...individual, id: '4', name: 'Refresco', available: false })
  const ui = render(<FoodCatalog complexId="6" category="todas" onCategory={vi.fn()} onAdd={vi.fn()} />)
  expect(ui.queryByText('Combo Nachos')).toBeNull()
  expect(ui.getByRole('button', { name: 'Refresco agotado' }).hasAttribute('disabled')).toBe(true)
  expect(ui.getByRole('button', { name: /Todo\s+3/ })).toBeTruthy()
  fireEvent.click(ui.getByRole('button', { name: 'Agregar Palomitas' }))
  expect((ui.getByRole('radio', { name: /Caramelo.*Agotado/ }) as HTMLInputElement).disabled).toBe(true)
  expect(ui.getByRole('radio', { name: 'Mantequilla' })).toBeTruthy()
  fireEvent.click(ui.getByRole('button', { name: 'Cerrar' }))
  fireEvent.click(ui.getByRole('button', { name: 'Agregar Combo Cuates' }))
  const flavor = ui.getByRole('radio', { name: /Caramelo.*Agotado/ }) as HTMLInputElement
  expect(flavor.disabled).toBe(true)
})

it('sin cine elegido no muestra precios: cambian según el cine', () => {
  const soda: Product = {
    id: '9', name: 'Refresco', category: { code: '3', name: 'Bebidas' }, structure: 'simple',
    description: '', basePriceCents: 6200, available: true, requiresTicketCode: false, rules: []
  }
  products.splice(0, products.length, soda)
  const withComplex = render(<FoodCatalog complexId="6" category="todas" onCategory={vi.fn()} onAdd={vi.fn()} />)
  expect(withComplex.getByText('$62')).toBeTruthy()
  cleanup()
  const browsing = render(<FoodCatalog complexId={null} browseComplexIds={['1', '6']} category="todas" onCategory={vi.fn()} onAdd={vi.fn()} />)
  expect(browsing.getByText('Refresco')).toBeTruthy()
  // Solo las tarjetas: la ventana de personalización (cerrada) no cuenta.
  expect(browsing.getByText('Refresco').closest('li')?.textContent).not.toContain('$')
})

it('ordena Para Compartir como Acaya y muestra el precio base de los maxicombos', () => {
  const category = { code: '5', name: 'Para Compartir' }
  const familiar: Product = {
    id: '10', name: 'Maxicombo Familiar', category, structure: 'combo', description: '',
    basePriceCents: 54500, available: true, requiresTicketCode: false,
    rules: [{ id: 'tamano', title: 'Palomitas: SELECCIONA EL TAMAÑO', kind: 'size', min: 1, max: 1, allowSplit: false,
      options: [{ id: 'jumbo', name: 'Jumbo', available: true, isDefault: true, extraCents: -1300 }] }]
  }
  products.splice(0, products.length, familiar,
    { ...familiar, id: '11', name: 'Maxicombo Personalizado Jumbo', basePriceCents: 52900 },
    { ...familiar, id: '12', name: 'Maxicombo Micha Mix', available: false })
  const ui = render(<FoodCatalog complexId="6" category={category.code} onCategory={vi.fn()} onAdd={vi.fn()} />)
  expect(ui.getAllByRole('heading', { level: 3 }).map(heading => heading.textContent)).toEqual([
    'Maxicombo Personalizado Jumbo', 'Maxicombo Familiar', 'Maxicombo Micha Mix'
  ])
  expect(ui.getByText('$545')).toBeTruthy()
  expect(ui.getByRole('button', { name: 'Maxicombo Micha Mix agotado' }).hasAttribute('disabled')).toBe(true)
})

it('muestra agotados y precios por variante en los helados configurables', () => {
  const category = { code: '7', name: 'Helados' }
  const magnum: Product = {
    id: '20', name: 'Magnum®', category, structure: 'combo', description: '',
    basePriceCents: 6700, available: true, requiresTicketCode: false,
    rules: [{
      id: 'sabor', title: 'Magnum®: SELECCIONA EL SABOR', kind: 'flavor', min: 1, max: 1, allowSplit: false,
      options: [
        { id: 'almendras', name: 'Almendras', available: true, isDefault: false, extraCents: 200 },
        { id: 'euphoria', name: 'Euphoria', available: false, isDefault: false, extraCents: 200 },
        { id: 'classic', name: 'Classic', available: true, isDefault: true, extraCents: 0 }
      ]
    }]
  }
  products.splice(0, products.length, magnum, { ...magnum, id: '21', name: 'Helado Micha', available: false })
  const ui = render(<FoodCatalog complexId="6" category={category.code} onCategory={vi.fn()} onAdd={vi.fn()} />)
  const soldOut = ui.getByRole('button', { name: 'Helado Micha agotado' })
  expect(soldOut.closest('li')?.textContent).not.toContain('$')
  fireEvent.click(ui.getByRole('button', { name: 'Agregar Magnum®' }))
  const radios = ui.getAllByRole('radio')
  expect(radios.map(radio => radio.closest('label')?.textContent)).toEqual([
    'Classic$67', 'Almendras$69', 'EuphoriaAgotado'
  ])
})

it.each([
  { complexId: '6', name: 'Helados', soldOutName: 'Mordisko® Oreo®' },
  { complexId: '2', name: 'Postres y Helados', soldOutName: 'Pastel de Zanahoria' },
  { complexId: '2', name: 'Bar', soldOutName: 'Cerveza Clásica' },
  { complexId: '13', name: 'Dulces y Chocolates', soldOutName: 'Skittles®' }
])('muestra las tarjetas simples agotadas al final de $name', ({ complexId, name, soldOutName }) => {
  const category = { code: '7', name }
  const soldOut: Product = {
    id: '20', name: soldOutName, category, structure: 'simple', description: '',
    basePriceCents: 6100, available: false, requiresTicketCode: false, rules: []
  }
  const inStock = { ...soldOut, id: '21', name: 'Postre disponible', available: true }
  products.splice(0, products.length, soldOut, inStock)
  const ui = render(<FoodCatalog complexId={complexId} category={category.code} onCategory={vi.fn()} onAdd={vi.fn()} />)

  expect(ui.getAllByRole('heading', { level: 3 }).map(heading => heading.textContent)).toEqual([inStock.name, soldOutName])
  const button = ui.getByRole('button', { name: `${soldOutName} agotado` })
  expect(button.hasAttribute('disabled')).toBe(true)
  expect(button.closest('li')?.textContent).not.toContain('$')
})

it('muestra los cinco Nuevos Lanzamientos de Acaya aunque solo uno tenga existencias', () => {
  const category = { code: '6719', name: 'Nuevos Lanzamientos' }
  const acayaLaunches: Pick<Product, 'id' | 'name' | 'structure' | 'available'>[] = [
    { id: '6737', name: 'Hot Dog Doritos', structure: 'combo', available: false },
    { id: '11663', name: 'Hot Dog Chips Jalapeño', structure: 'combo', available: true },
    { id: '11647', name: 'M&M Mega Peanut Butter', structure: 'simple', available: false },
    { id: '11621', name: 'Skittles® Fuego', structure: 'simple', available: false },
    { id: '6715', name: 'Solero Paradise®', structure: 'simple', available: false }
  ]
  products.splice(0, products.length, ...acayaLaunches.map(product => ({
    ...product, category, description: '', basePriceCents: 9000, requiresTicketCode: false, rules: []
  })))
  const ui = render(<FoodCatalog complexId="6" category={category.code} onCategory={vi.fn()} onAdd={vi.fn()} />)

  expect(ui.getByRole('button', { name: /Nuevos Lanzamientos\s+5/ })).toBeTruthy()
  expect(ui.getAllByRole('heading', { level: 3 }).map(heading => heading.textContent)).toEqual([
    'Hot Dog Chips Jalapeño', 'Hot Dog Doritos', 'M&M Mega Peanut Butter', 'Skittles® Fuego', 'Solero Paradise®'
  ])
  const soldOut = ui.getAllByRole('button', { name: / agotado$/ })
  expect(soldOut).toHaveLength(4)
  expect(soldOut.every(button => button.hasAttribute('disabled'))).toBe(true)
})
