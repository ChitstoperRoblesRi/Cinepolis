/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "mock" usa el backend simulado del navegador; "cinepolis", la API del equipo. */
  readonly VITE_API_MODE?: 'mock' | 'cinepolis'
  readonly VITE_API_BASE_URL?: string
  readonly VITE_HUB_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

/** Versión de la compilación, inyectada por Vite. */
declare const __APP_VERSION__: string

