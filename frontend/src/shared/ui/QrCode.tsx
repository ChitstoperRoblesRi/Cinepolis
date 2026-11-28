import { useMemo } from 'react'
import { qrPath } from '@/shared/lib/qr'

/** Devuelve `null` si el texto no cabe ni en la versión mayor de QR. */
function tryPath(value: string) {
  try { return qrPath(value) } catch { return null }
}

export default function QrCode({ value, label }: { value: string; label: string }) {
  const qr = useMemo(() => tryPath(value), [value])
  if (!qr) return (
    <p role="img" aria-label={label} className="notice" style={{ aspectRatio: 1, display: 'grid', placeItems: 'center', textAlign: 'center', margin: 0 }}>
      Código QR no disponible. Muestra el folio de tu compra en taquilla.
    </p>
  )
  return (
    <svg viewBox={`0 0 ${qr.box} ${qr.box}`} role="img" aria-label={label} shapeRendering="crispEdges"
      style={{ width: '100%', height: 'auto', aspectRatio: 1, borderRadius: 8 }}>
      <rect width={qr.box} height={qr.box} fill="#fff" />
      <path d={qr.path} fill="#000" />
    </svg>
  )
}
