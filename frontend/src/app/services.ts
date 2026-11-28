/**
 * Raíz de composición: el único archivo que decide qué implementación usa cada puerto.
 * Los dos modos usan el mismo adaptador (`adapters/cinepolis`); solo cambia el transporte:
 * la API del equipo con `fetch` y SignalR, o el simulador del navegador (`src/mocks`).
 * Pasar de uno a otro es cambiar `apiMode` en `config.json`.
 */
import { createContext, useContext } from 'react'
import type { Services } from '@/domain/ports'
import type { AppConfig } from './config'

export const ServicesContext = createContext<Services | null>(null)
export const ConfigContext = createContext<AppConfig | null>(null)

export async function createServices(config: AppConfig): Promise<Services> {
  const [{ createCinepolisAdapters }, { connectTo }] = await Promise.all([import('@/adapters/cinepolis/adapters'), import('@/adapters/cinepolis/hub')])
  if (config.apiMode === 'cinepolis')
    return createCinepolisAdapters({ mode: 'cinepolis', baseUrl: config.apiBaseUrl, connect: connectTo(config.hubUrl) })
  // El simulador se descarga aparte y solo en este modo.
  const { createMockTransport } = await import('@/mocks')
  return createCinepolisAdapters(createMockTransport({ baseUrl: config.apiBaseUrl, latencyMs: config.mock.latencyMs, failureRate: config.mock.failureRate }))
}

export function useConfig(): AppConfig {
  const config = useContext(ConfigContext)
  if (!config) throw new Error('La configuración no se cargó.')
  return config
}

export function useServices(): Services {
  const services = useContext(ServicesContext)
  if (!services) throw new Error('Los servicios no se inicializaron.')
  return services
}
