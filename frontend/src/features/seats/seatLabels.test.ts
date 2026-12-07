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

  it('conserva el sentido descendente y deja vacíos los pasillos', () => {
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

  it('numera la guía sin repetir números cuando las filas tienen distintos desplazamientos', () => {
    const layout: SeatLayout = {
      id: 'l', version: 1,
      rows: [
        { label: 'A', cells: [null, null, seat('A1'), seat('A2'), seat('A3')] },
        { label: 'B', cells: [null, null, seat('B1'), seat('B2'), seat('B3')] },
        { label: 'C', cells: [seat('C1'), seat('C2'), seat('C3'), seat('C4'), seat('C5')] }
      ]
    }
    expect(columnNumbers(layout)).toEqual(['1', '2', '3', '4', '5'])
    expect(layout.rows[0]?.cells[2]?.label).toBe('A1')
  })
})
