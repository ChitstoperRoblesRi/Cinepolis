import type { SeatCell, SeatLayout } from '@/domain/models'

/** Número del asiento sin la letra de la fila: «E6» → «6». */
export function seatNumber(rowLabel: string, seat: SeatCell) {
  return seat.label.startsWith(rowLabel) ? seat.label.slice(rowLabel.length) : seat.label
}

/**
 * Numera las columnas ocupadas en el sentido del mapa y deja vacíos los pasillos.
 */
export function columnNumbers(layout: SeatLayout): (string | null)[] {
  const width = Math.max(0, ...layout.rows.map(row => row.cells.length))
  const occupied = new Set<number>()
  let direction = 0
  for (const row of layout.rows) {
    const numbers: number[] = []
    row.cells.forEach((cell, column) => {
      if (!cell) return
      occupied.add(column)
      const label = seatNumber(row.label, cell)
      if (/^\d+$/.test(label)) numbers.push(Number(label))
    })
    if (numbers.length >= 2) direction += Math.sign(numbers.at(-1)! - numbers[0]!)
  }
  const step = direction < 0 ? -1 : 1
  let number = step < 0 ? occupied.size : 1
  return Array.from({ length: width }, (_, column) => {
    if (!occupied.has(column)) return null
    const label = String(number)
    number += step
    return label
  })
}
