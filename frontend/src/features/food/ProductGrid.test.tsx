import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
import type { Product } from '@/domain/models'
import { ProductArt } from './ProductGrid'

afterEach(cleanup)

const product = (imageUrl: string | null): Product => ({
  id: '1', name: 'Palomitas', description: '', category: { code: '2', name: 'Clásicos' }, structure: 'simple',
  basePriceCents: 9000, imageUrl, available: true, requiresTicketCode: false, rules: []
})

describe('imagen del producto', () => {
  it('muestra la imagen cuando la API la envía', () => {
    const { container } = render(<ProductArt product={product('https://ejemplo.com/palomitas.png')} />)
    expect(container.querySelector('img')?.getAttribute('src')).toBe('https://ejemplo.com/palomitas.png')
  })

  it('vuelve a la inicial si no hay imagen o si no carga', () => {
    const sin = render(<ProductArt product={product(null)} />)
    expect(sin.container.querySelector('img')).toBeNull()
    expect(sin.container.textContent).toBe('P')
    cleanup()

    const rota = render(<ProductArt product={product('https://ejemplo.com/rota.png')} />)
    fireEvent.error(rota.container.querySelector('img')!)
    expect(rota.container.querySelector('img')).toBeNull()
    expect(rota.container.textContent).toBe('P')
  })
})
