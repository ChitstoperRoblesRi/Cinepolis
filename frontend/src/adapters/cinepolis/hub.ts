/**
 * Conexión única al hub `SalaHub` (`/hubs/sala`). La comparten el canal de asientos y los apartados,
 * porque el backend liga cada apartado al `ConnectionId` que lo pidió:
 *   cliente → UnirseAFuncion(funcionId), DejarFuncion(funcionId)
 *             SeleccionarAsiento(funcionId, asientoId): bool, LiberarAsiento(funcionId, asientoId): bool
 *             RenovarApartado(funcionId): int (asientos renovados; el apartado vuelve a durar 7 minutos)
 *             ObtenerTokenReserva(): string (credencial de 6 minutos para el checkout)
 *   hub → AsientoActualizado({ funcionId, asientoId, estado })
 *
 * Mientras exista un apartado la conexión no se cierra. Si se cae y se reconecta, el servidor ve otra
 * conexión: los apartados anteriores dejan de servir y se marcan como perdidos.
 */
import { HubConnectionBuilder, HubConnectionState, LogLevel, type HubConnection, type IRetryPolicy } from '@microsoft/signalr'
import type { ChannelStatus, SeatChannelPort } from '@/domain/ports'
import type { Hold, SeatEvent } from '@/domain/models'
import { ApiError } from '@/shared/lib/errors'
import { toSeatStatus } from './mappers'
import type { CambioEstadoAsiento } from './dto'

/** `LimpiezaReservas` libera los apartados a los 7 minutos (`MinutosReserva`). */
export const HOLD_MINUTES = 7

const retryForever: IRetryPolicy = {
  nextRetryDelayInMilliseconds: ({ previousRetryCount }) =>
    Math.min(30000, 1000 * 2 ** Math.min(previousRetryCount, 5)) * (0.7 + Math.random() * 0.6)
}

interface Handlers {
  onEvent: (event: SeatEvent) => void
  onStatus: (status: ChannelStatus) => void
  onReconnected: () => void
}

interface HoldRecord extends Hold {
  connectionId: string
}

/** Lo que este cliente usa de `HubConnection`. El simulador entrega una conexión falsa con la misma forma. */
export type HubLike = Pick<HubConnection, 'state' | 'connectionId' | 'start' | 'stop' | 'invoke' | 'on' | 'onreconnecting' | 'onreconnected' | 'onclose'>

/** Conexión real al hub, con reconexión automática. */
export function connectTo(hubUrl: string): () => HubLike {
  return () => new HubConnectionBuilder()
    .withUrl(hubUrl)
    .withAutomaticReconnect(retryForever)
    .configureLogging(LogLevel.Warning)
    .build()
}

export interface SalaHubClient {
  seatChannel: SeatChannelPort
  /** Versión local del estado de una función. Se toma antes de pedir la foto para no perder eventos en vuelo. */
  version(screeningId: string): number
  createHold(screeningId: string, seatIds: string[]): Promise<Hold>
  updateHold(holdId: string, seatIds: string[]): Promise<Hold>
  getHold(holdId: string): Hold
  releaseHold(holdId: string): Promise<void>
  /** Vuelve a dar el tiempo completo al apartado. Se llama mientras el cliente está activo. */
  renewHold(holdId: string): Promise<Hold>
  /** Olvida el apartado sin liberarlo: sus asientos ya se vendieron. */
  forgetHold(holdId: string): void
  reservationToken(holdId: string): Promise<string>
}

export function createSalaHubClient(connect: () => HubLike): SalaHubClient {
  let connection: HubLike | null = null
  let starting: Promise<void> | null = null
  const subscriptions = new Map<string, Set<Handlers>>()
  const versions = new Map<string, number>()
  const holds = new Map<string, HoldRecord>()
  /** Operaciones de apartado en curso: mientras haya alguna, la conexión no se cierra (se perderían). */
  let inflight = 0
  async function tracked<T>(work: () => Promise<T>): Promise<T> {
    inflight++
    try { return await work() } finally { inflight-- }
  }

  const broadcast = (status: ChannelStatus) => subscriptions.forEach(set => set.forEach(handler => handler.onStatus(status)))

  function build(): HubLike {
    const hub = connect()

    hub.on('AsientoActualizado', (payload: CambioEstadoAsiento) => {
      if (typeof payload?.funcionId !== 'number' || typeof payload.asientoId !== 'number' || typeof payload.estado !== 'string') return
      const screeningId = String(payload.funcionId)
      const version = (versions.get(screeningId) ?? 0) + 1
      versions.set(screeningId, version)
      const event: SeatEvent = { screeningId, version, changes: { [String(payload.asientoId)]: toSeatStatus(payload.estado) } }
      subscriptions.get(screeningId)?.forEach(handler => handler.onEvent(event))
    })
    hub.onreconnecting(() => broadcast('reconnecting'))
    hub.onreconnected(() => {
      void (async () => {
        for (const screeningId of subscriptions.keys()) await hub.invoke('UnirseAFuncion', Number(screeningId)).catch(() => undefined)
        broadcast('connected')
        subscriptions.forEach(set => set.forEach(handler => handler.onReconnected()))
      })()
    })
    hub.onclose(() => broadcast('disconnected'))
    return hub
  }

  async function ensureStarted(): Promise<HubLike> {
    connection ??= build()
    const hub = connection
    if (hub.state === HubConnectionState.Connected) return hub
    starting ??= (async () => {
      for (let attempt = 0; ; attempt++) {
        try {
          if (hub.state === HubConnectionState.Disconnected) await hub.start()
          return
        } catch (error) {
          if (attempt >= 3) throw error
          await new Promise(resolve => setTimeout(resolve, 1000 * (attempt + 1)))
        }
      }
    })().finally(() => { starting = null })
    await starting
    // Se lee de nuevo: el estado cambió mientras se esperaba el arranque.
    if ((hub.state as HubConnectionState) !== HubConnectionState.Connected) throw new ApiError({ status: 0, code: 'NETWORK', detail: 'Sin conexión con la sala.' })
    return hub
  }

  async function stopIfIdle() {
    if (subscriptions.size || holds.size || inflight || !connection) return
    await connection.stop().catch(() => undefined)
  }

  function alive(record: HoldRecord): boolean {
    return record.connectionId === connection?.connectionId && connection.state === HubConnectionState.Connected &&
      record.expiresAt.getTime() > Date.now()
  }

  function live(holdId: string): HoldRecord {
    const record = holds.get(holdId)
    if (!record) throw new ApiError({ status: 404, code: 'NOT_FOUND' })
    if (!alive(record)) {
      holds.delete(holdId)
      throw new ApiError({ status: 409, code: 'HOLD_EXPIRED' })
    }
    return record
  }

  /** Aparta los asientos uno por uno. Si alguno ya no está libre, libera los que sí tomó y reporta cuáles fallaron. */
  async function take(hub: HubLike, screeningId: string, seatIds: string[]): Promise<void> {
    const taken: string[] = []
    const conflicts: string[] = []
    for (const seatId of seatIds) {
      const ok = await hub.invoke<boolean>('SeleccionarAsiento', Number(screeningId), Number(seatId))
      if (ok) taken.push(seatId)
      else conflicts.push(seatId)
    }
    if (conflicts.length) {
      await Promise.all(taken.map(seatId => hub.invoke('LiberarAsiento', Number(screeningId), Number(seatId)).catch(() => undefined)))
      throw new ApiError({ status: 409, code: 'SEAT_CONFLICT', extra: { conflictingSeatIds: conflicts } })
    }
  }

  const snapshot = (record: HoldRecord): Hold => ({ id: record.id, screeningId: record.screeningId, seatIds: [...record.seatIds], expiresAt: record.expiresAt })

  const seatChannel: SeatChannelPort = {
    async subscribe(screeningId, handlers) {
      handlers.onStatus('connecting')
      const set = subscriptions.get(screeningId) ?? new Set()
      set.add(handlers)
      subscriptions.set(screeningId, set)
      try {
        const hub = await ensureStarted()
        if (set.size === 1) await hub.invoke('UnirseAFuncion', Number(screeningId))
        handlers.onStatus('connected')
      } catch {
        handlers.onStatus('disconnected')
      }
      return async () => {
        set.delete(handlers)
        if (set.size) return
        subscriptions.delete(screeningId)
        if (connection?.state === HubConnectionState.Connected)
          await connection.invoke('DejarFuncion', Number(screeningId)).catch(() => undefined)
        await stopIfIdle()
      }
    }
  }

  return {
    seatChannel,
    version: screeningId => versions.get(screeningId) ?? 0,

    createHold: (screeningId, seatIds) => tracked(async () => {
      const hub = await ensureStarted()
      await take(hub, screeningId, seatIds)
      const record: HoldRecord = {
        id: crypto.randomUUID(), screeningId, seatIds: [...seatIds],
        expiresAt: new Date(Date.now() + HOLD_MINUTES * 60_000), connectionId: hub.connectionId ?? ''
      }
      holds.set(record.id, record)
      return snapshot(record)
    }),

    /**
     * Primero libera los asientos que salen y después aparta los nuevos: el servidor limita los asientos por conexión,
     * así que cambiar uno por otro con el máximo elegido funciona. Si un asiento nuevo ya no está libre, el apartado
     * queda sin los que salieron ni los nuevos y se reporta el conflicto.
     */
    updateHold: (holdId, seatIds) => tracked(async () => {
      const record = live(holdId)
      const hub = await ensureStarted()
      const added = seatIds.filter(id => !record.seatIds.includes(id))
      const removed = record.seatIds.filter(id => !seatIds.includes(id))
      await Promise.all(removed.map(seatId => hub.invoke('LiberarAsiento', Number(record.screeningId), Number(seatId)).catch(() => undefined)))
      record.seatIds = record.seatIds.filter(id => !removed.includes(id))
      await take(hub, record.screeningId, added)
      record.seatIds = [...seatIds]
      return snapshot(record)
    }),

    async renewHold(holdId) {
      const record = live(holdId)
      const hub = await ensureStarted()
      const renewed = await hub.invoke<number>('RenovarApartado', Number(record.screeningId))
      if (record.seatIds.length && !renewed) {
        holds.delete(holdId)
        throw new ApiError({ status: 409, code: 'HOLD_EXPIRED' })
      }
      record.expiresAt = new Date(Date.now() + HOLD_MINUTES * 60_000)
      return snapshot(record)
    },

    getHold: holdId => snapshot(live(holdId)),

    /**
     * Libera los asientos y después olvida el apartado. El orden importa: si se olvidara antes, otra parte del cliente
     * (el mapa al cerrarse) podía cerrar la conexión con las liberaciones en camino, y el servidor los dejaba ocupados.
     */
    async releaseHold(holdId) {
      const record = holds.get(holdId)
      await tracked(async () => {
        if (record && connection?.state === HubConnectionState.Connected && record.connectionId === connection.connectionId) {
          const hub = connection
          await Promise.all(record.seatIds.map(seatId => hub.invoke('LiberarAsiento', Number(record.screeningId), Number(seatId)).catch(() => undefined)))
        }
      })
      holds.delete(holdId)
      await stopIfIdle()
    },

    forgetHold(holdId) {
      holds.delete(holdId)
      void stopIfIdle()
    },

    async reservationToken(holdId) {
      live(holdId)
      const hub = await ensureStarted()
      return hub.invoke<string>('ObtenerTokenReserva')
    }
  }
}
