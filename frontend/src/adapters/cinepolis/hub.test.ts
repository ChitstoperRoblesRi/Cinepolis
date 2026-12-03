import { describe, expect, it } from 'vitest'
import { HubConnectionState } from '@microsoft/signalr'
import { createSalaHubClient, type HubLike } from './hub'

/** Conexión falsa con respuestas lentas, como la red real: registra el orden de las llamadas y del cierre. */
function slowHub() {
  const log: string[] = []
  const hub = {
    state: HubConnectionState.Disconnected as HubConnectionState,
    connectionId: 'c1',
    start() { hub.state = HubConnectionState.Connected; return Promise.resolve() },
    stop() { log.push('stop'); hub.state = HubConnectionState.Disconnected; return Promise.resolve() },
    async invoke(method: string, ...args: unknown[]) {
      await new Promise(resolve => setTimeout(resolve, method === 'LiberarAsiento' ? 30 : 1))
      // Una invocación que termina con la conexión cerrada se pierde.
      if (hub.state !== HubConnectionState.Connected) { log.push(`perdida ${method}`); throw new Error('cerrada') }
      log.push(`${method} ${args.join(',')}`)
      return method === 'SeleccionarAsiento' ? true : undefined
    },
    on() {}, onreconnecting() {}, onreconnected() {}, onclose() {}
  }
  return { hub: hub as unknown as HubLike, log }
}

describe('cliente del hub de la sala', () => {
  it('no cierra la conexión hasta que terminan de liberarse los asientos', async () => {
    const { hub, log } = slowHub()
    const client = createSalaHubClient(() => hub)
    const unsubscribe = await client.seatChannel.subscribe('7', { onEvent: () => undefined, onStatus: () => undefined, onReconnected: () => undefined })
    const hold = await client.createHold('7', ['1', '2'])
    // Al salir de la compra se libera el apartado y, al mismo tiempo, el mapa deja de escuchar la función.
    await Promise.all([client.releaseHold(hold.id), unsubscribe()])
    expect(log.filter(entry => entry.startsWith('perdida'))).toEqual([])
    expect(log).toContain('LiberarAsiento 7,1')
    expect(log).toContain('LiberarAsiento 7,2')
    expect(log.at(-1)).toBe('stop')
  })
})
