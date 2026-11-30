import type { SeatCell, SeatLayout } from '@/domain/models'

/** Número del asiento sin la letra de la fila: «E6» → «6». */
export function seatNumber(rowLabel: string, seat: SeatCell) {
  return seat.label.startsWith(rowLabel) ? seat.label.slice(rowLabel.length) : seat.label
}

/**
 * Número de cada columna para las guías de arriba y abajo: el que más se repite entre las filas.
 * Los pasillos (columnas sin asientos) quedan vacíos.
 */
export function columnNumbers(layout: SeatLayout): (string | null)[] {
  const width = Math.max(0, ...layout.rows.map(row => row.cells.length))
  return Array.from({ length: width }, (_, column) => {
    const counts = new Map<string, number>()
    for (const row of layout.rows) {
      const cell = row.cells[column]
      if (cell) counts.set(seatNumber(row.label, cell), (counts.get(seatNumber(row.label, cell)) ?? 0) + 1)
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
  })
}
