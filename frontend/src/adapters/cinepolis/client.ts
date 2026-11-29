/**
 * Cliente HTTP para la API del equipo. Agrega el JWT de Club cuando existe y convierte
 * los Problem Details de ASP.NET Core (sin `code`) en el `ApiError` que entiende la interfaz.
 */
import { ApiError, isAbort, toApiError, type ErrorCode } from '@/shared/lib/errors'
import type { RespuestaLogin } from './dto'

/** Misma clave y forma que usaba el frontend anterior, para no cerrar sesiones abiertas. */
const SESSION_KEY = 'cinepolis.club'

export function readToken(): RespuestaLogin | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const data = JSON.parse(raw) as Partial<RespuestaLogin>
    if (typeof data.accessToken === 'string' && typeof data.expiraUtc === 'string' && Date.parse(data.expiraUtc) > Date.now())
      return { accessToken: data.accessToken, expiraUtc: data.expiraUtc }
    sessionStorage.removeItem(SESSION_KEY)
  } catch { /* Almacenamiento bloqueado o dato viejo: se trata como invitado. */ }
  return null
}

export function saveToken(token: RespuestaLogin | null) {
  try {
    if (token) sessionStorage.setItem(SESSION_KEY, JSON.stringify(token))
    else sessionStorage.removeItem(SESSION_KEY)
  } catch { /* Sin almacenamiento la sesión dura lo que la pestaña. */ }
}

/** Traduce los mensajes de conflicto (409) del backend a los códigos que usa la interfaz. */
export function conflictCode(title: string): ErrorCode {
  const text = title.toLowerCase()
  if (text.includes('precio cambió')) return 'QUOTE_CHANGED'
  if (text.includes('reserva vigente')) return 'HOLD_EXPIRED'
  if (text.includes('función o tarifa')) return 'SCREENING_CLOSED'
  if (text.includes('producto no disponible')) return 'OUT_OF_STOCK'
  if (text.includes('saldo vigente de club')) return 'INSUFFICIENT_POINTS'
  return 'CONFLICT'
}

function problemToError(status: number, body: unknown, retryAfter: string | null): ApiError {
  const problem = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  const title = typeof problem.title === 'string' ? problem.title : undefined
  const detail = typeof problem.detail === 'string' ? problem.detail : title
  const fields = problem.errors && typeof problem.errors === 'object' ? problem.errors as Record<string, string[]> : undefined
  const code: ErrorCode = status === 400 ? 'VALIDATION_FAILED'
    : status === 401 ? 'SESSION_REQUIRED'
      : status === 403 ? 'FORBIDDEN'
        : status === 404 ? 'NOT_FOUND'
          : status === 409 ? conflictCode(title ?? '')
            : status === 429 ? 'RATE_LIMITED'
              : status >= 500 ? 'SERVICE_UNAVAILABLE' : 'UNKNOWN'
  const seconds = Number(retryAfter)
  return new ApiError({
    status, code, detail, fields,
    traceId: typeof problem.traceId === 'string' ? problem.traceId : undefined,
    retryAfterSeconds: Number.isFinite(seconds) && seconds > 0 ? seconds : undefined
  })
}

export interface ApiClient {
  get<T>(path: string, options?: { query?: Record<string, string | number | undefined>; signal?: AbortSignal; auth?: boolean }): Promise<T>
  post<T>(path: string, body: unknown, options?: { auth?: boolean }): Promise<T>
}

export function createApiClient(baseUrl: string, fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis)): ApiClient {
  const base = baseUrl.replace(/\/$/, '')

  async function send<T>(method: 'GET' | 'POST', path: string, body: unknown, query: Record<string, string | number | undefined> | undefined,
    signal: AbortSignal | undefined, auth: boolean): Promise<T> {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(query ?? {})) if (value !== undefined) params.set(key, String(value))
    const headers: Record<string, string> = { Accept: 'application/json, application/problem+json' }
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    const token = auth ? readToken() : null
    if (token) headers.Authorization = `Bearer ${token.accessToken}`

    const timeout = AbortSignal.timeout(20000)
    let response: Response
    try {
      response = await fetchImpl(`${base}${path}${params.size ? `?${params.toString()}` : ''}`, {
        method, headers, body: body === undefined ? undefined : JSON.stringify(body), cache: 'no-store',
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout
      })
    } catch (error) {
      if (isAbort(error) && signal?.aborted) throw error
      if (timeout.aborted) throw new ApiError({ status: 0, code: 'TIMEOUT' })
      throw toApiError(error)
    }
    const text = await response.text()
    let json: unknown
    try { json = text ? JSON.parse(text) : undefined } catch { json = undefined }
    if (!response.ok) {
      // Un JWT vencido o firmado con otra clave (la API de desarrollo la regenera al reiniciar) cierra la sesión.
      if (response.status === 401 && token) saveToken(null)
      throw problemToError(response.status, json, response.headers.get('Retry-After'))
    }
    if (text && json === undefined) throw new ApiError({ status: response.status, code: 'MALFORMED_RESPONSE' })
    return json as T
  }

  return {
    get: (path, options = {}) => send('GET', path, undefined, options.query, options.signal, options.auth ?? false),
    post: (path, body, options = {}) => send('POST', path, body, undefined, undefined, options.auth ?? false)
  }
}
