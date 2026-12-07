/** Logotipo de texto del Club: «CLUB» en degradado cálido y «cinépolis» en el color del texto. */
import { cx } from '@/shared/lib/cx'
import styles from './ClubMark.module.css'

export default function ClubMark({ className, size = 'medium' }: { className?: string; size?: 'small' | 'medium' | 'large' }) {
  return (
    <span className={cx(styles.mark, styles[size], className)} role="img" aria-label="Club Cinépolis">
      <span className={styles.club} aria-hidden="true">CLUB</span>
      <span className={styles.name} aria-hidden="true">cinépolis</span>
    </span>
  )
}
