/**
 * Transporte simulado para `createCinepolisAdapters`: un `fetch` y una conexión al hub que atienden en el navegador
 * el mismo contrato que `backend/Cinepolis.API`. Solo se descarga en modo "mock".
 */
import { HubConnectionState } from '@microsoft/signalr'
import type { Transport } from '@/adapters/cinepolis/adapters'
import type { HubLike } from '@/adapters/cinepolis/hub'
import { atender, barrer, credencial, escuchar, liberar, liberarConexion, renovar, seleccionar } from './server'

export interface MockOptions {
  baseUrl: string
  latencyMs: [number, number]
  failureRate: number
}

function esperar(ms: number, signal?: AbortSignal | null) {
  return new Promise<void>((resolve, reject) => {
    const cancelar = () => reject(new DOMException('Cancelado', 'AbortError'))
    if (signal?.aborted) return cancelar()
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => { clearTimeout(timer); cancelar() }, { once: true })
  })
}

export function createMockTransport(options: MockOptions): Transport {
  const base = new URL(options.baseUrl, globalThis.location?.origin ?? 'http://localhost')
  const prefix = base.pathname.replace(/\/$/, '')
  const latencia = () => {
    const [min, max] = options.latencyMs
    return min + Math.random() * Math.max(0, max - min)
  }

  const fetchImpl: typeof fetch = async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, base)
    await esperar(latencia(), init?.signal)
    const headers = new Headers(init?.headers)
    const reply = options.failureRate > 0 && Math.random() < options.failureRate
      ? { status: 503, body: { status: 503, title: 'Falla simulada.' } }
      : atender({
        method: (init?.method ?? 'GET').toUpperCase(),
        path: url.pathname.slice(prefix.length) || '/',
        query: url.searchParams,
        body: typeof init?.body === 'string' ? JSON.parse(init.body) as unknown : undefined,
        token: headers.get('Authorization')?.replace(/^Bearer /, '') ?? null
      })
    const type = reply.status >= 400 ? 'application/problem+json' : 'application/json'
    return new Response(reply.body === undefined ? null : JSON.stringify(reply.body), { status: reply.status, headers: { 'Content-Type': type } })
  }

  return { mode: 'mock', baseUrl: options.baseUrl, fetchImpl, connect: () => createFakeHub(latencia) }
}

let barrendero: ReturnType<typeof setInterval> | null = null
let abiertas = 0

/** Conexión falsa a `SalaHub`: mismos métodos, mismo evento y apartados ligados a su `connectionId`. */
function createFakeHub(latencia: () => number): HubLike {
  const grupos = new Set<number>()
  const handlers = new Map<string, (...args: unknown[]) => void>()
  const alCerrar: (() => void)[] = []
  let dejarDeEscuchar: (() => void) | null = null

  const hub = {
    state: HubConnectionState.Disconnected,
    connectionId: null as string | null,

    async start() {
      await esperar(latencia())
      hub.connectionId = crypto.randomUUID()
      hub.state = HubConnectionState.Connected
      dejarDeEscuchar = escuchar(grupos, cambio => handlers.get('asientoactualizado')?.(cambio))
      abiertas++
      barrendero ??= setInterval(barrer, 3000)
    },

    stop() {
      if (hub.state !== HubConnectionState.Connected) return Promise.resolve()
      liberarConexion(hub.connectionId!)
      dejarDeEscuchar?.()
      grupos.clear()
      hub.state = HubConnectionState.Disconnected
      if (--abiertas === 0 && barrendero) {
        clearInterval(barrendero)
        barrendero = null
      }
      alCerrar.forEach(callback => callback())
      return Promise.resolve()
    },

    async invoke(method: string, ...args: unknown[]): Promise<unknown> {
      await esperar(latencia() / 3)
      const conexion = hub.connectionId!
      const [funcionId, asientoId] = args as [number, number]
      switch (method) {
        case 'UnirseAFuncion': grupos.add(funcionId); return undefined
        case 'DejarFuncion': grupos.delete(funcionId); return undefined
        case 'SeleccionarAsiento': return seleccionar(funcionId, asientoId, conexion)
        case 'LiberarAsiento': return liberar(funcionId, asientoId, conexion)
        case 'RenovarApartado': return renovar(funcionId, conexion)
        case 'ObtenerTokenReserva': return credencial(conexion)
        default: throw new Error(`Método desconocido del hub: ${method}`)
      }
    },

    // SignalR compara los nombres de evento sin distinguir mayúsculas.
    on(name: string, handler: (...args: unknown[]) => void) { handlers.set(name.toLowerCase(), handler) },
    onreconnecting() { /* El simulador no pierde la conexión. */ },
    onreconnected() { /* El simulador no pierde la conexión. */ },
    onclose(callback: () => void) { alCerrar.push(callback) }
  }
  return hub as unknown as HubLike
}
