/**
 * Código QR generado en el navegador con `qrcode-generator`, para no enviar el token de acceso a servicios externos.
 * La versión se elige según el largo: el `qrPayload` de la API (folio protegido con DataProtection) mide unos 155 caracteres.
 */
import qrcode from 'qrcode-generator'

/** Margen claro alrededor del código, en módulos. */
export const QR_MARGIN = 4

const utf8 = (text: string) => [...new TextEncoder().encode(text)]

/** Matriz de módulos (`true` = oscuro). Corrección M. Lanza un error si el texto excede la capacidad de un QR. */
export function qrMatrix(text: string): boolean[][] {
  qrcode.stringToBytes = utf8
  const qr = qrcode(0, 'M')
  qr.addData(text, 'Byte')
  qr.make()
  const size = qr.getModuleCount()
  return Array.from({ length: size }, (_, row) => Array.from({ length: size }, (_, col) => qr.isDark(row, col)))
}

/** Ruta SVG con margen y el lado total del lienzo. */
export function qrPath(text: string): { path: string; box: number } {
  const matrix = qrMatrix(text)
  const path = matrix
    .flatMap((row, y) => row.map((dark, x) => dark ? `M${x + QR_MARGIN} ${y + QR_MARGIN}h1v1h-1z` : ''))
    .join('')
  return { path, box: matrix.length + QR_MARGIN * 2 }
}
