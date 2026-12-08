import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
import { appStore } from '@/app/stores/app'
import type { Product } from '@/domain/models'
import { clearMemberData, memberData } from '@/features/account/memberData'
import ProductGrid, { ProductArt } from './ProductGrid'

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

it('permite guardar en favoritos solo las tarjetas disponibles', () => {
  const session = appStore.getState().session
  const email = 'favoritos@example.com'
  appStore.getState().setSession({ kind: 'customer', email, displayName: 'Socio', csrfToken: null })
  try {
    const inStock = product(null)
    const soldOut = { ...inStock, id: '2', name: 'Refresco', available: false }
    const ui = render(<ProductGrid products={[inStock, soldOut]} onChoose={vi.fn()} />)

    expect(ui.queryByRole('button', { name: 'Guardar Refresco en favoritos' })).toBeNull()
    fireEvent.click(ui.getByRole('button', { name: 'Guardar Palomitas en favoritos' }))
    expect(memberData(email).favoriteProducts.map(item => item.id)).toEqual([inStock.id])
  } finally {
    cleanup()
    clearMemberData(email)
    appStore.getState().setSession(session)
  }
})
