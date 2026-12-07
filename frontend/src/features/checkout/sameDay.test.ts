import { describe, expect, it } from 'vitest'
import { sellsFoodFor } from './sameDay'

describe('alimentos el mismo día', () => {
  const now = new Date('2026-12-06T20:00:00-06:00')
  it('se venden para funciones de hoy', () => {
    expect(sellsFoodFor({ businessDate: '2026-12-06', startsAt: '2026-12-06T22:00:00-06:00' }, 'America/Mexico_City', now)).toBe(true)
  })
  it('no para funciones de un día posterior', () => {
    expect(sellsFoodFor({ businessDate: '2026-12-07', startsAt: '2026-12-07T18:00:00-06:00' }, 'America/Mexico_City', now)).toBe(false)
  })
  it('la función de madrugada de hoy sí cuenta', () => {
    const lateNight = new Date('2026-12-07T00:30:00-06:00')
    expect(sellsFoodFor({ businessDate: '2026-12-06', startsAt: '2026-12-07T01:00:00-06:00' }, 'America/Mexico_City', lateNight)).toBe(true)
  })
})
