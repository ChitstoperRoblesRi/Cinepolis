import { describe, expect, it } from 'vitest'
import type { SeatLayout } from '@/domain/models'
import { columnNumbers, seatNumber } from './seatLabels'

const seat = (label: string) => ({ id: label, label, kind: 'standard' as const })

describe('numeración del mapa', () => {
  it('quita la letra de la fila', () => {
    expect(seatNumber('E', seat('E6'))).toBe('6')
    expect(seatNumber('AA', seat('AA12'))).toBe('12')
    expect(seatNumber('B', seat('X1'))).toBe('X1')
  })

  it('numera las columnas con el número más común y deja vacíos los pasillos', () => {
    const layout: SeatLayout = {
      id: 'l', version: 1,
      rows: [
        { label: 'A', cells: [seat('A3'), null, seat('A2'), seat('A1')] },
        { label: 'B', cells: [seat('B3'), null, seat('B2'), seat('B1')] },
        // La última fila deja libre un extremo y su numeración se recorre.
        { label: 'C', cells: [null, null, seat('C2'), seat('C1')] }
      ]
    }
    expect(columnNumbers(layout)).toEqual(['3', null, '2', '1'])
  })
})
