import Wordmark from '@/shared/ui/Wordmark'
import { cx } from '@/shared/lib/cx'
import styles from './BrandMark.module.css'

/**
 * Marca del sitio: el logotipo de Cinépolis. `tone` dice sobre qué fondo va: claro (azul principal)
 * u oscuro (blanco, en el pie). El encabezado lo cambia a blanco sobre la portada con `--brand-color`.
 */
export default function BrandMark({ tone = 'light' }: { tone?: 'light' | 'dark' }) {
  return (
    <span className={cx(styles.brand, tone === 'dark' && styles.dark)} role="img" aria-label="Cinépolis">
      <Wordmark className={`brand-wordmark ${styles.mark}`} />
    </span>
  )
}
