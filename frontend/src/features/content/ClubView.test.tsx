import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ConfigContext, ServicesContext } from '@/app/services'
import { appStore } from '@/app/stores/app'
import { CLUB_LEVELS } from '@/adapters/cinepolis/content'
import type { AppConfig } from '@/app/config'
import type { Services } from '@/domain/ports'
import type { ClubMembership } from '@/domain/models'
import ClubView, { levelCodeOf } from './ClubView'

const member: ClubMembership = {
  memberNumber: '1000000000000004', firstName: 'Ana', lastName: 'López', levelName: 'Club Cinépolis Fan', pointsPercent: 5, visits: 3,
  nextLevel: { name: 'Fanático', minVisits: 12 }, pointsBalanceCents: 3700, pointsExpireOn: '2027-12-31',
  movements: [{ purchaseId: 'WEB-1', at: new Date('2030-03-10T18:00:00Z'), description: 'Duna', pointsCents: 450 }]
}

function setup(email: string | null) {
  appStore.getState().setSession(email
    ? { kind: 'customer', email, displayName: 'Ana', csrfToken: null }
    : { kind: 'guest', email: null, displayName: null, csrfToken: null })
  const club = { getProgram: vi.fn().mockResolvedValue({ levels: CLUB_LEVELS }), getMembership: vi.fn().mockResolvedValue(email ? member : null) }
  const services = { mode: 'cinepolis', club } as unknown as Services
  const config = { apiMode: 'cinepolis', features: { realtimeSeats: true, onlinePayments: true, accounts: true } } as AppConfig
  render(
    <ConfigContext value={config}>
      <ServicesContext value={services}>
        <QueryClientProvider client={new QueryClient()}>
          <MemoryRouter><ClubView /></MemoryRouter>
        </QueryClientProvider>
      </ServicesContext>
    </ConfigContext>
  )
  return club
}

afterEach(() => {
  cleanup()
  appStore.getState().setSession({ kind: 'guest', email: null, displayName: null, csrfToken: null })
})

describe('ClubView', () => {
  it('relaciona el nombre del nivel de la base con el nivel de referencia', () => {
    expect(levelCodeOf('Fan', CLUB_LEVELS)).toBe('fan')
    expect(levelCodeOf('Club Cinépolis Súper Fanático', CLUB_LEVELS)).toBe('super-fanatico')
    expect(levelCodeOf('Fanático', CLUB_LEVELS)).toBe('fanatico')
    expect(levelCodeOf('Platino', CLUB_LEVELS)).toBeNull()
  })

  it('muestra la tarjeta, el saldo, el avance y los movimientos del socio', async () => {
    setup('ana@example.com')
    expect(await screen.findByRole('heading', { name: 'Hola, Ana' })).toBeTruthy()
    expect(screen.getByText('1000 0000 0000 0004')).toBeTruthy()
    expect(screen.getByText('37')).toBeTruthy()
    expect(screen.getByText('Te faltan 9 visitas para ser Fanático.')).toBeTruthy()
    expect(screen.getByText('+4.5')).toBeTruthy()
    expect(screen.getByText('Tu nivel').closest('li')?.querySelector('h3')?.textContent).toBe('Fan')
    expect(screen.queryByRole('link', { name: 'Unirme o iniciar sesión' })).toBeNull()
  })

  it('a un invitado le ofrece entrar o registrarse en Mi cuenta', async () => {
    const club = setup(null)
    expect((await screen.findByRole('link', { name: 'Unirme o iniciar sesión' })).getAttribute('href')).toBe('/mi-cuenta?destino=club')
    expect(await screen.findByRole('heading', { name: 'Fanático' })).toBeTruthy()
    expect(club.getMembership).not.toHaveBeenCalled()
  })
})
