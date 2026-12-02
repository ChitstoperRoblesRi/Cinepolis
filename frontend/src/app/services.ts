import { createContext, useContext } from 'react'
import type { Services } from '@/domain/ports'
import type { AppConfig } from './config'

export const ServicesContext = createContext<Services | null>(null)
export const ConfigContext = createContext<AppConfig | null>(null)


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

