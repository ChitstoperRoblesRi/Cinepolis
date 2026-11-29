import { useMemo } from 'react'
import { useAppStore } from '@/app/stores/app'
import { serverNow } from '@/shared/lib/clock'
import { addDays, dateInZone, DEFAULT_TIME_ZONE } from '@/shared/lib/datetime'

/**
 * Días de la barra: al menos `minimum` desde hoy y, si hay funciones más adelante, hasta la última.
 * La API vende con semanas de anticipación; un número fijo de días dejaba funciones sin forma de elegirlas.
 */
export function buildScheduleDays(today: string, minimum: number, available?: readonly string[] | null): string[] {
  const last = available?.reduce((max, day) => (day > max ? day : max), today) ?? today
  const days: string[] = []
  for (let day = today; days.length < minimum || day <= last; day = addDays(day, 1)) days.push(day)
  return days
}

/** Días de cartelera según el reloj del servidor y la zona del complejo, no del dispositivo. */
export function useScheduleDays(available?: readonly string[] | null) {
  const timeZone = useAppStore(state => state.primaryComplex?.timeZone ?? DEFAULT_TIME_ZONE)
  const scheduleDays = useAppStore(state => state.limits.scheduleDays)
  const today = dateInZone(new Date(serverNow()), timeZone)
  const days = useMemo(() => buildScheduleDays(today, scheduleDays, available), [today, scheduleDays, available])
  return { today, days, timeZone }
}
