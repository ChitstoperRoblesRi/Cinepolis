import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, within } from '@testing-library/react'
import { toProduct } from '@/adapters/cinepolis/mappers'
import ProductCustomizer from './ProductCustomizer'

afterEach(cleanup)

it('cambia los sabores y los recargos de Nachos al cambiar el tamaño', () => {
  const option = (opcionId: number, nombre: string, extra = 0, esPredeterminada = false) =>
    ({ opcionId, nombre, extra, esPredeterminada, precioVariante: null })
  const rule = { min: 1, max: 1, grupoTitulo: 'Nachos', bloquePalomitas: null }
  const product = toProduct({
    productoId: 3, categoriaId: 1, catalogoId: 23, nombreProducto: 'Combo Nachos', estructura: 'combo',
    precio: 327, descripcion: '', imagenUrl: null, reglas: [
      { ...rule, reglaId: 1, titulo: 'Tamaño', tipoModificador: 'size', opciones: [option(11, 'Grandes', 0, true), option(12, 'Chicos', -15)] },
      { ...rule, reglaId: 2, titulo: 'Sabor', tipoModificador: 'flavor', tamanosAplicables: [11], opciones: [option(21, 'Clásicos', 0, true), option(22, 'Doritos® Nacho', 20)] },
      { ...rule, reglaId: 3, titulo: 'Sabor', tipoModificador: 'flavor', tamanosAplicables: [12], opciones: [option(31, 'Clásicos', 0, true), option(32, 'Doritos® Nacho', 18)] },
      { ...rule, reglaId: 4, titulo: 'Extras', tipoModificador: 'extra', opciones: [option(41, 'Extra queso', 29, true), option(42, 'Sin extra')] }
    ]
  }, { categoriaId: 1, nombreCategoria: 'Combos', productos: [], combos: [] })
  const add = vi.fn()
  const ui = render(<ProductCustomizer product={product} onClose={vi.fn()} onAdd={add} />)
  fireEvent.click(ui.getByRole('button', { name: 'Editar Nachos' }))
  fireEvent.click(ui.getByRole('radio', { name: /Doritos.*\$20/ }))
  fireEvent.click(ui.getByRole('radio', { name: /Chicos/ }))
  expect(ui.queryByRole('radio', { name: /Doritos.*\$20/ })).toBeNull()
  fireEvent.click(ui.getByRole('radio', { name: /Doritos.*\$18/ }))
  fireEvent.click(ui.getByRole('button', { name: /Guardar/ }))
  fireEvent.click(ui.getByRole('button', { name: /Agregar 1 combo.*\$359/ }))
  expect(add).toHaveBeenCalledWith(expect.objectContaining({ choices: [
    { ruleId: '1', optionIds: ['12'] }, { ruleId: '2', optionIds: [] },
    { ruleId: '3', optionIds: ['32'] }, { ruleId: '4', optionIds: ['41'] }
  ] }))
})

it('permite dos sabores de ICEE disponibles y envía solo sus identificadores', () => {
  const product = toProduct({
    productoId: 6722, categoriaId: 1, catalogoId: 20, nombreProducto: 'ICEE®', estructura: 'combo',
    precio: 107, descripcion: '', imagenUrl: null, reglas: [{
      reglaId: 29987, titulo: 'Sabor', grupoTitulo: 'ICEE', tipoModificador: 'flavor', bloquePalomitas: null,
      min: 1, max: 2, repartirPorcion: true, opciones: ['Cereza', 'Frambuesa Azul', 'Mango'].map((nombre, i) =>
        ({ opcionId: i + 1, nombre, extra: 0, precioVariante: null, esPredeterminada: i === 0, disponible: i !== 2 }))
    }]
  }, { categoriaId: 1, nombreCategoria: 'Clásicos', productos: [], combos: [] })
  const add = vi.fn()
  const ui = render(<ProductCustomizer product={product} onClose={vi.fn()} onAdd={add} />)
  expect(ui.getByText(/mitad y mitad/)).toBeTruthy()
  expect((ui.getByRole('checkbox', { name: /Mango.*Agotado/ }) as HTMLInputElement).disabled).toBe(true)
  fireEvent.click(ui.getByRole('checkbox', { name: 'Frambuesa Azul' }))
  fireEvent.click(ui.getByRole('button', { name: /Agregar 1 producto.*\$107/ }))
  expect(add).toHaveBeenCalledWith(expect.objectContaining({ choices: [{ ruleId: '29987', optionIds: ['1', '2'] }], estimateCents: 10700 }))
})

it('abre el Combo Clásico con Coca-Cola regular primero y muestra la botella aunque falte su URL', () => {
  const product = toProduct({
    productoId: 2, categoriaId: 1, catalogoId: 20, nombreProducto: 'Combo Clásico', estructura: 'combo',
    precio: 100, descripcion: '', imagenUrl: null, reglas: [{
      reglaId: 3, tipoModificador: 'flavor', titulo: 'Sabor', grupoTitulo: 'Refresco', bloquePalomitas: null,
      min: 1, max: 1, opciones: ['Sprite', 'Agua Ciel® 1 lt', 'Coca-Cola® Light', 'Coca-Cola®'].map((nombre, i) =>
        ({ nombre, opcionId: i + 1, disponible: i !== 0, extra: 0, precioVariante: null, imagenUrl: null }))
    }]
  }, { categoriaId: 1, nombreCategoria: 'Combos', productos: [], combos: [] })
  const ui = render(<ProductCustomizer product={product} onClose={vi.fn()} onAdd={vi.fn()} />)
  // El combo abre con la lista de lo que incluye; el refresco se edita con su botón.
  expect(ui.getByText('Coca-Cola®')).toBeTruthy()
  fireEvent.click(ui.getByRole('button', { name: 'Editar Refresco' }))
  const radios = ui.getAllByRole('radio') as HTMLInputElement[]
  expect(radios.map(r => r.labels?.[0]?.textContent)).toEqual(['Coca-Cola®', 'Agua Ciel® 1 lt', 'Coca-Cola® Light', 'SpriteAgotado'])
  expect(radios[0]?.checked).toBe(true)
  expect(radios[1]?.labels?.[0]?.querySelector('img')?.src).toContain('/agua_1000_small.png')
})

it('prioriza las opciones predeterminadas de un combo para llevar y mantiene su orden al editar la selección', () => {
  const option = (opcionId: number, nombre: string, disponible = true) => ({ opcionId, nombre, disponible, extra: 0, precioVariante: null })
  const product = toProduct({
    productoId: 1, categoriaId: 1, catalogoId: 20, nombreProducto: 'Maxicombo Para llevar', estructura: 'combo', precio: 200, descripcion: '', imagenUrl: null,
    reglas: [
      { reglaId: 1, tipoModificador: 'size', titulo: 'Tamaño', grupoTitulo: 'Palomitas', bloquePalomitas: 1,
        min: 1, max: 1, opciones: [option(10, 'Para llevar'), { ...option(11, 'Jumbo'), extra: -13 }] },
      { reglaId: 2, tipoModificador: 'flavor', titulo: 'Sabor', grupoTitulo: 'Palomitas', bloquePalomitas: 1,
        min: 1, max: 4, maximosPorTamano: { 10: 4, 11: 2 },
        opciones: [option(20, 'Mantequilla'), { ...option(21, 'Caramelo'), extra: 5 }, option(22, 'Queso', false)] }
    ]
  }, { categoriaId: 1, nombreCategoria: 'Para compartir', productos: [], combos: [] })
  const add = vi.fn()
  const ui = render(<ProductCustomizer product={product} onClose={() => {}} onAdd={add} />)
  fireEvent.click(ui.getByRole('button', { name: 'Personalizar paso a paso' }))
  expect(ui.getByText(/Paso 1 de 1/)).toBeTruthy()
  expect(ui.getAllByRole('radio')[0]).toBe(ui.getByRole('radio', { name: /Para llevar.*\$200/ }))
  const butter = ui.getByRole('checkbox', { name: 'Mantequilla' }) as HTMLInputElement
  expect(ui.getAllByRole('checkbox')[0]).toBe(butter)
  expect(butter.checked).toBe(true)
  const soldOut = ui.getByRole('checkbox', { name: /Queso.*Agotado/ }) as HTMLInputElement
  expect(soldOut.disabled).toBe(true)
  const caramel = ui.getByRole('checkbox', { name: /Caramelo/ }) as HTMLInputElement
  const sizeLabels = () => ui.getAllByRole('radio').map(radio => radio.closest('label')?.textContent)
  const initialSizes = sizeLabels()
  fireEvent.click(caramel)
  expect(caramel.checked).toBe(true)
  expect(sizeLabels()).toEqual(initialSizes)
  expect(ui.getByRole('button', { name: /Agregar 1 combo.*\$205/ })).toBeTruthy()
  fireEvent.click(ui.getByRole('radio', { name: /Jumbo.*\$187/ }))
  expect(ui.getAllByRole('radio')[0]).toBe(ui.getByRole('radio', { name: /Para llevar.*\$200/ }))
  expect(caramel.checked).toBe(false)
  fireEvent.click(ui.getByRole('button', { name: /Agregar 1 combo/ }))
  expect(add).toHaveBeenCalledWith(expect.objectContaining({
    choices: [{ ruleId: '1', optionIds: ['11'] }, { ruleId: '2', optionIds: ['20'] }]
  }))
})

it('conserva el Jumbo incluido y solo suma el recargo real de la bebida del Combo Magnum', () => {
  const option = (opcionId: number, nombre: string, extra = 0, esPredeterminada = false) =>
    ({ opcionId, nombre, extra, esPredeterminada, precioVariante: null })
  const product = toProduct({
    productoId: 10, categoriaId: 1, catalogoId: 6, nombreProducto: 'Combo Magnum®', estructura: 'combo',
    precio: 270, descripcion: '', imagenUrl: null, reglas: [
      { reglaId: 1, tipoModificador: 'size', titulo: 'Tamaño', grupoTitulo: 'Refresco', bloquePalomitas: null,
        min: 1, max: 1, seleccionFija: true, opciones: [option(10, 'Jumbo', 0, true)] },
      { reglaId: 2, tipoModificador: 'flavor', titulo: 'Sabor', grupoTitulo: 'Refresco', bloquePalomitas: null,
        min: 1, max: 1, opciones: [option(20, 'Coca-Cola®', 0, true), option(21, 'Fuze Tea® Sin Azúcar', 5)] },
      { reglaId: 3, tipoModificador: 'flavor', titulo: 'Sabor', grupoTitulo: 'Magnum®', bloquePalomitas: null,
        min: 1, max: 1, opciones: [option(30, 'Classic', 0, true), option(31, 'Almendras')] }
    ]
  }, { categoriaId: 1, nombreCategoria: 'Combos', productos: [], combos: [] })
  const add = vi.fn()
  const ui = render(<ProductCustomizer product={product} onClose={vi.fn()} onAdd={add}
    initial={{ quantity: 1, choices: { '1': ['99'], '2': ['20'], '3': ['30'] } }} />)

  expect(ui.getByText('Jumbo · Coca-Cola®')).toBeTruthy()
  fireEvent.click(ui.getByRole('button', { name: 'Editar Magnum®' }))
  fireEvent.click(ui.getByRole('radio', { name: 'Almendras' }))
  fireEvent.click(ui.getByRole('button', { name: 'Guardar' }))
  expect(ui.getByRole('button', { name: /Guardar cambios.*\$270/ })).toBeTruthy()

  fireEvent.click(ui.getByRole('button', { name: 'Editar Refresco' }))
  const size = ui.getByRole('group', { name: 'SELECCIONA EL TAMAÑO Incluido' })
  const jumbo = within(size).getByRole<HTMLInputElement>('radio', { name: 'Jumbo 1.2 L' })
  expect(jumbo.checked).toBe(true)
  expect(jumbo.disabled).toBe(true)
  expect(size.querySelector('img')?.getAttribute('src')).toContain('refresco_jumbo_icon.png')
  expect(ui.getAllByRole('radio')).toHaveLength(3)
  fireEvent.click(ui.getByRole('radio', { name: /Fuze Tea.*\+\$5/ }))
  fireEvent.click(ui.getByRole('button', { name: 'Guardar' }))
  fireEvent.click(ui.getByRole('button', { name: /Guardar cambios.*\$275/ }))
  expect(add).toHaveBeenCalledWith(expect.objectContaining({
    estimateCents: 27500,
    choices: [{ ruleId: '1', optionIds: ['10'] }, { ruleId: '2', optionIds: ['21'] }, { ruleId: '3', optionIds: ['31'] }]
  }))
})

describe('combos por pasos', () => {
  const option = (opcionId: number, nombre: string, extra = 0) => ({ opcionId, nombre, disponible: true, extra, precioVariante: null })
  const combo = () => toProduct({
    productoId: 5, categoriaId: 1, catalogoId: 20, nombreProducto: 'Combo Pareja', estructura: 'combo', precio: 150, descripcion: '', imagenUrl: null,
    reglas: [
      { reglaId: 1, tipoModificador: 'flavor', titulo: 'Sabor', grupoTitulo: 'Palomitas', bloquePalomitas: 1, min: 1, max: 1,
        opciones: [{ ...option(10, 'Mantequilla'), esPredeterminada: true }, option(11, 'Caramelo', 5)] },
      { reglaId: 2, tipoModificador: 'flavor', titulo: 'Sabor', grupoTitulo: 'Refresco 1', bloquePalomitas: null, min: 1, max: 1,
        opciones: [{ ...option(20, 'Coca-Cola®'), esPredeterminada: true }, option(21, 'Sprite')] },
      { reglaId: 3, tipoModificador: 'size', titulo: 'Tamaño', grupoTitulo: 'Nachos', bloquePalomitas: null, min: 1, max: 1,
        opciones: [{ ...option(30, 'Chicos'), esPredeterminada: true }] }
    ]
  }, { categoriaId: 1, nombreCategoria: 'Combos', productos: [], combos: [] })

  it('lista lo que incluye y se agrega con la configuración predeterminada', () => {
    const add = vi.fn()
    const ui = render(<ProductCustomizer product={combo()} onClose={vi.fn()} onAdd={add} />)
    expect(ui.getAllByRole('listitem').map(item => item.textContent)).toEqual([
      'PalomitasMantequilla Editar', 'Refresco 1Coca-Cola® Editar', 'NachosChicosIncluido'
    ])
    fireEvent.click(ui.getByRole('button', { name: /Agregar 1 combo/ }))
    expect(add).toHaveBeenCalledWith(expect.objectContaining({
      choices: [{ ruleId: '1', optionIds: ['10'] }, { ruleId: '2', optionIds: ['20'] }, { ruleId: '3', optionIds: ['30'] }]
    }))
  })

  it('paso a paso: Atrás deshace lo cambiado en el paso actual y el último paso agrega', () => {
    const add = vi.fn()
    const ui = render(<ProductCustomizer product={combo()} onClose={vi.fn()} onAdd={add} />)
    fireEvent.click(ui.getByRole('button', { name: 'Personalizar paso a paso' }))
    // Solo los productos con algo que elegir son pasos: Palomitas y Refresco 1.
    expect(ui.getByText(/Paso 1 de 2/)).toBeTruthy()
    fireEvent.click(ui.getByRole('radio', { name: /Caramelo/ }))
    fireEvent.click(ui.getByRole('button', { name: /Siguiente/ }))
    expect(ui.getByText(/Paso 2 de 2/)).toBeTruthy()
    fireEvent.click(ui.getByRole('radio', { name: 'Sprite' }))
    // Atrás: el refresco vuelve a Coca-Cola y las palomitas conservan Caramelo.
    fireEvent.click(ui.getByRole('button', { name: /Atrás/ }))
    expect((ui.getByRole('radio', { name: /Caramelo/ }) as HTMLInputElement).checked).toBe(true)
    fireEvent.click(ui.getByRole('button', { name: /Siguiente/ }))
    expect((ui.getByRole('radio', { name: 'Coca-Cola®' }) as HTMLInputElement).checked).toBe(true)
    fireEvent.click(ui.getByRole('button', { name: /Agregar 1 combo · \$155/ }))
    expect(add).toHaveBeenCalledWith(expect.objectContaining({
      choices: [{ ruleId: '1', optionIds: ['11'] }, { ruleId: '2', optionIds: ['20'] }, { ruleId: '3', optionIds: ['30'] }]
    }))
  })

  it('editar un producto: Guardar conserva el cambio y Cancelar lo deshace', () => {
    const ui = render(<ProductCustomizer product={combo()} onClose={vi.fn()} onAdd={vi.fn()} />)
    fireEvent.click(ui.getByRole('button', { name: 'Editar Refresco 1' }))
    fireEvent.click(ui.getByRole('radio', { name: 'Sprite' }))
    fireEvent.click(ui.getByRole('button', { name: 'Cancelar' }))
    expect(ui.getByText('Coca-Cola®')).toBeTruthy()
    fireEvent.click(ui.getByRole('button', { name: 'Editar Refresco 1' }))
    fireEvent.click(ui.getByRole('radio', { name: 'Sprite' }))
    fireEvent.click(ui.getByRole('button', { name: 'Guardar' }))
    expect(ui.getByText('Sprite')).toBeTruthy()
  })
})
