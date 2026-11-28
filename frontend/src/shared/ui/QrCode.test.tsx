import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import QrCode from './QrCode'

afterEach(cleanup)

describe('código QR', () => {
  it('dibuja el QR cuando el texto cabe', () => {
    const { container } = render(<QrCode value="CPA1:WEB-123" label="Acceso" />)
    expect(container.querySelector('svg path')).not.toBeNull()
  })

  it('dibuja el QR largo de la API (folio protegido, unos 155 caracteres)', () => {
    const { container } = render(<QrCode value={`CPA1:${'A'.repeat(155)}`} label="Acceso" />)
    expect(container.querySelector('svg path')).not.toBeNull()
  })

  it('si el texto no cabe en ningún QR, muestra un aviso en lugar de romper la página', () => {
    const { container } = render(<QrCode value={'x'.repeat(4000)} label="Acceso" />)
    expect(container.querySelector('svg')).toBeNull()
    expect(container.textContent).toContain('Muestra el folio de tu compra en taquilla.')
  })
})
