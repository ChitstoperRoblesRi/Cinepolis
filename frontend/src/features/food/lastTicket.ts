/**
 * Última compra de boletos hecha en este navegador, para que la dulcería abra en ese cine.
 * Solo guarda el folio, el complejo y la hora de la función; nada de precios ni datos personales.
 */
import { local } from '@/shared/lib/storage'

const KEY = 'cp-last-ticket'
/** Margen desde el inicio de la función: ninguna película dura más. */
const VALID_HOURS = 4

export interface LastTicket {
  ticketCode: string
  complexId: string
  startsAt: string
}

export function rememberTicket(ticket: LastTicket) {
  local.set(KEY, ticket)
}

export function forgetTicket(ticketCode: string) {
  if (local.get<LastTicket | null>(KEY, null)?.ticketCode === ticketCode) local.remove(KEY)
}

/** La última compra, mientras su función no haya terminado. */
export function lastTicket(now = Date.now()): LastTicket | null {
  const ticket = local.get<LastTicket | null>(KEY, null)
  if (!ticket) return null
  if (Date.parse(ticket.startsAt) + VALID_HOURS * 3_600_000 < now) {
    local.remove(KEY)
    return null
  }
  return ticket
}
