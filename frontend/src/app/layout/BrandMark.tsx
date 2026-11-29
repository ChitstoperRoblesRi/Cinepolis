import logo from '@/assets/logo-fondo-oscuro.svg'
import styles from './BrandMark.module.css'

/** Marca del sitio, sobre fondos oscuros. La clase global `brand-word` permite reducir el texto en celular. */
export default function BrandMark() {
  return (
    <span className={styles.brand} aria-label="Cinépolis">
      <img className={styles.mark} src={logo} alt="" />
      <span className={`brand-word ${styles.word}`} aria-hidden="true">cinépolis</span>
    </span>
  )
}
