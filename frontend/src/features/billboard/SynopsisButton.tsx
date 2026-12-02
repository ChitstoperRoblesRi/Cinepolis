/** Enlace «Ver sinopsis» de las tarjetas de película: abre la ficha en una ventana (`SynopsisDialog`). */
import { Info } from 'lucide-react'
import { useAppStore } from '@/app/stores/app'
import { cx } from '@/shared/lib/cx'
import styles from './SynopsisButton.module.css'

export default function SynopsisButton({ slug, title, className }: { slug: string; title: string; className?: string }) {
  const showSynopsis = useAppStore(state => state.showSynopsis)
  return (
    <button type="button" className={cx(styles.button, className)} aria-haspopup="dialog" aria-label={`Ver sinopsis de ${title}`} onClick={() => showSynopsis(slug)}>
      <Info size={15} aria-hidden="true" /> Ver sinopsis
    </button>
  )
}
