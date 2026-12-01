/** Nombre de un cine con su distintivo VIP al final, como en el sitio oficial. */
import type { Complex } from '@/domain/models'

export default function ComplexName({ complex }: { complex: Pick<Complex, 'name' | 'kind'> | null | undefined }) {
  if (!complex) return null
  return (
    <>
      {complex.name}
      {complex.kind === 'vip' && <span className="vip-tag" aria-label="(VIP)">VIP</span>}
    </>
  )
}
