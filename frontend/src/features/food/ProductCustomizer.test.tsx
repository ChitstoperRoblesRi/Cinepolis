import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
import { toProduct } from '@/adapters/cinepolis/mappers'
import ProductCustomizer from './ProductCustomizer'

afterEach(cleanup)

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
