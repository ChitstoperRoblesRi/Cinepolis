import { describe, expect, it } from 'vitest'
import { buildScheduleDays, nextScheduleDate } from './dates'

describe('nextScheduleDate', () => {
  it('conserva hoy si todavía hay funciones o se desconocen las fechas', () => {
    expect(nextScheduleDate('2026-12-06', ['2026-12-07', '2026-12-06'])).toBe('2026-12-06')
    expect(nextScheduleDate('2026-12-06')).toBe('2026-12-06')
  })

  it('elige el primer día futuro con funciones aunque haya días intermedios vacíos', () => {
    expect(nextScheduleDate('2026-12-06', ['2026-12-10', '2026-12-05', '2026-12-08'])).toBe('2026-12-08')
  })
})

describe('buildScheduleDays', () => {
  it('muestra el mínimo de días mientras no se conozcan las fechas con funciones', () => {
    const days = buildScheduleDays('2026-11-28', 14)
    expect(days).toHaveLength(14)
    expect(days[0]).toBe('2026-11-28')
    expect(days.at(-1)).toBe('2026-12-11')
  })

  it('muestra solo los días con funciones, ordenados y sin repetir', () => {
    expect(buildScheduleDays('2026-11-28', 14, ['2026-12-16', '2026-11-29', '2026-12-30', '2026-12-16']))
      .toEqual(['2026-11-29', '2026-12-16', '2026-12-30'])
  })

  it('omite los días que ya pasaron', () => {
    expect(buildScheduleDays('2026-12-08', 14, ['2026-12-07', '2026-12-08', '2026-12-10'])).toEqual(['2026-12-08', '2026-12-10'])
  })

  it('cruza el fin de año', () => {
    expect(buildScheduleDays('2026-12-30', 2, ['2027-01-02', '2026-12-31'])).toEqual(['2026-12-31', '2027-01-02'])
  })

  it('sin funciones conocidas vuelve al calendario', () => {
    expect(buildScheduleDays('2026-12-30', 3, [])).toEqual(['2026-12-30', '2026-12-31', '2027-01-01'])
  })
})
