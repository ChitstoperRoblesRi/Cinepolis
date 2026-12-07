/**
 * Regla de negocio: los alimentos solo se venden para el mismo día. Una compra de boletos para un día posterior
 * no lleva alimentos (se omite el paso «Alimentos»). Cuenta como «hoy» la fecha de negocio de la función o la fecha
 * en que empieza, en la zona del cine: así una función de madrugada que pertenece al día anterior también entra.
 */
import { DEFAULT_TIME_ZONE, dateInZone } from '@/shared/lib/datetime'

export function sellsFoodFor(screening: { businessDate?: string | undefined; startsAt: Date | string }, timeZone = DEFAULT_TIME_ZONE, now = new Date()): boolean {
  const today = dateInZone(now, timeZone)
  const startsOn = dateInZone(new Date(screening.startsAt), timeZone)
  return screening.businessDate === today || startsOn === today
}

export const FOOD_SAME_DAY_NOTICE = 'Los alimentos solo se venden para funciones de hoy. Puedes pedirlos en la Dulcería el día de tu función.'
