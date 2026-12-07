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

it('oculta las tarjetas agotadas y reserva las opciones agotadas para el interior de los combos', () => {
  const individual: Product = {
    id: '1', name: 'Palomitas', category: { code: '2', name: 'Clásicos' }, structure: 'combo',
    description: '', basePriceCents: 10000, available: true, requiresTicketCode: false,
    rules: [{ id: 'sabor', title: 'Sabor', kind: 'flavor', min: 1, max: 1, allowSplit: false,
      options: ['Mantequilla', 'Caramelo'].map((name, i) =>
        ({ id: String(i), name, available: i === 0, isDefault: false, extraCents: 0 })) }]
  }
  products.splice(0, products.length, individual, { ...individual, id: '2', name: 'Combo Cuates' },
    { ...individual, id: '3', name: 'Combo Nachos', available: false })
  const ui = render(<FoodCatalog complexId="6" category="todas" onCategory={vi.fn()} onAdd={vi.fn()} />)
  expect(ui.queryByText('Combo Nachos')).toBeNull()
  expect(ui.getByRole('button', { name: /Todo\s+2/ })).toBeTruthy()
  fireEvent.click(ui.getByRole('button', { name: 'Agregar Palomitas' }))
  expect(ui.queryByText('Caramelo')).toBeNull()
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
