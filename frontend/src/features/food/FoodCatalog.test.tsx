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

it('muestra productos y opciones agotados en Clásicos y Combos', () => {
  const individual: Product = {
    id: '1', name: 'Palomitas', category: { code: '2', name: 'Clásicos' }, structure: 'combo',
    description: '', basePriceCents: 10000, available: true, requiresTicketCode: false,
    rules: [{ id: 'sabor', title: 'Sabor', kind: 'flavor', min: 1, max: 1, allowSplit: false,
      options: ['Mantequilla', 'Caramelo'].map((name, i) =>
        ({ id: String(i), name, available: i === 0, isDefault: false, extraCents: 0 })) }]
  }
  const comboCategory = { code: '3', name: 'Combos' }
  products.splice(0, products.length, individual,
    { ...individual, id: '3', name: 'Combo Nachos', available: false, category: comboCategory },
    { ...individual, id: '2', name: 'Combo Cuates', category: comboCategory },
    { ...individual, id: '4', name: 'Refresco', available: false })
  const ui = render(<FoodCatalog complexId="6" category="todas" onCategory={vi.fn()} onAdd={vi.fn()} />)
  const comboAgotado = ui.getByRole('button', { name: 'Combo Nachos agotado' })
  expect(comboAgotado.hasAttribute('disabled')).toBe(true)
  expect(comboAgotado.closest('li')?.textContent).not.toContain('$')
  expect(ui.queryByRole('button', { name: 'Guardar Combo Nachos en favoritos' })).toBeNull()
  const combos = ui.getByRole('region', { name: 'Combos' })
  expect([...combos.querySelectorAll('h3')].map(title => title.textContent)).toEqual(['Combo Cuates', 'Combo Nachos'])
  expect(ui.getByRole('button', { name: 'Refresco agotado' }).hasAttribute('disabled')).toBe(true)
  expect(ui.getByRole('button', { name: /Todo\s+4/ })).toBeTruthy()
  fireEvent.click(ui.getByRole('button', { name: 'Agregar Palomitas' }))
  expect((ui.getByRole('radio', { name: /Caramelo.*Agotado/ }) as HTMLInputElement).disabled).toBe(true)
  expect(ui.getByRole('radio', { name: 'Mantequilla' })).toBeTruthy()
  fireEvent.click(ui.getByRole('button', { name: 'Cerrar' }))
  fireEvent.click(ui.getByRole('button', { name: 'Agregar Combo Cuates' }))
  // Una sola opción disponible no debe impedir consultar las alternativas agotadas.
  fireEvent.click(ui.getByRole('button', { name: 'Editar Combo Cuates' }))
  expect(ui.getByRole('radio', { name: /Caramelo.*Agotado/ }).hasAttribute('disabled')).toBe(true)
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
    id: '20', name: 'Magnum®', category, structure: 'simple', description: '',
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

it('con sesión, los favoritos van primero y tienen su categoría', async () => {
  const { appStore } = await import('@/app/stores/app')
  const { memberDataStore, toggleFavoriteProduct } = await import('@/features/account/memberData')
  const base: Product = {
    id: '20', name: 'Agua', category: { code: '3', name: 'Bebidas' }, structure: 'simple',
    description: '', basePriceCents: 3000, available: true, requiresTicketCode: false, rules: []
  }
  products.splice(0, products.length, base, { ...base, id: '21', name: 'Refresco' }, { ...base, id: '22', name: 'Nachos', category: { code: '4', name: 'Snacks' } })
  appStore.getState().setSession({ kind: 'customer', email: 'ana@example.com', displayName: 'Ana', csrfToken: null })
  toggleFavoriteProduct('ana@example.com', { id: '21', name: 'Refresco', complexId: '6', imageUrl: null, categoryCode: '3' })
  try {
    const onCategory = vi.fn()
    const ui = render(<FoodCatalog complexId="6" category="todas" onCategory={onCategory} onAdd={vi.fn()} />)
    const chips = ui.getAllByRole('button').filter(button => button.classList.contains('chip')).map(button => button.textContent)
    expect(chips.slice(0, 2)).toEqual(['Todo 3', 'Favoritos 1'])
    expect(ui.getAllByRole('heading', { level: 2 }).map(heading => heading.textContent)).toEqual(['Favoritos', 'Bebidas', 'Snacks'])
    // Dentro de su categoría, el favorito también va antes que los demás.
    const bebidas = ui.getByRole('heading', { name: 'Bebidas' }).parentElement!
    expect([...bebidas.querySelectorAll('h3')].map(title => title.textContent)).toEqual(['Refresco', 'Agua'])
    cleanup()
    const only = render(<FoodCatalog complexId="6" category="favoritos" onCategory={onCategory} onAdd={vi.fn()} />)
    expect([...only.container.querySelectorAll('h3')].map(title => title.textContent)).toEqual(['Refresco'])
  } finally {
    appStore.getState().setSession({ kind: 'guest', email: null, displayName: null, csrfToken: null })
    memberDataStore.setState({}, true)
  }
})
