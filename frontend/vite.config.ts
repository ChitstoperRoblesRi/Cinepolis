import { fileURLToPath, URL } from 'node:url'
import { readFileSync } from 'node:fs'
import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  // El servidor de desarrollo reenvía /api y /hubs al backend (mismo origen, sin CORS).
  // VITE_PROXY_TARGET=http://localhost:5000 apunta directo a Kestrel en lugar de Kong.
  // Sin variable se usa Kong local (docker compose up -d kong), que reenvía a la API del equipo.
  const target = env.VITE_PROXY_TARGET ?? 'http://localhost:8000'

  return {
    plugins: [react()],
    // Clases de los módulos CSS disponibles también en camelCase (`styles.seatTicket` para `.seat-ticket`).
    css: { modules: { localsConvention: 'camelCase' } },
    define: {
      __APP_VERSION__: JSON.stringify(pkg.version)
    },
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) }
    },
    server: {
      port: 5173,
      strictPort: false,
      proxy: target
        ? {
          '/api': { target, changeOrigin: true },
          '/hubs': { target, changeOrigin: true, ws: true }
        }
        : undefined
    },
    build: {
      target: 'es2022',
      // Mapas para el servicio de errores; no se referencian desde los archivos publicados.
      sourcemap: 'hidden'
    },
    test: {
      environment: 'happy-dom',
      environmentOptions: { happyDOM: { url: 'http://localhost:5173/' } },
      include: ['src/**/*.test.{ts,tsx}'],
      restoreMocks: true
    }
  }
})
