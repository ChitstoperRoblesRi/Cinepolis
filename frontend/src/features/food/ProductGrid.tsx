import { useState, type CSSProperties } from 'react'
import { Plus } from 'lucide-react'
import type { Product } from '@/domain/models'
import { formatMoney } from '@/shared/lib/money'
import { hashHue } from '@/shared/lib/text'
import { cx } from '@/shared/lib/cx'
import { fromPriceCents } from './selection'
import FavoriteButton from '@/features/account/FavoriteButton'
import styles from './ProductGrid.module.css'

/** Imagen del producto; si no hay o no carga, la tarjeta de color con la inicial. */
export function ProductArt({ product, className }: { product: Product; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null)
  const src = product.imageUrl && product.imageUrl !== failed ? product.imageUrl : null
  if (src) {
    return (
      <div className={cx(styles.art, styles.photo, className)} aria-hidden="true">
        <img src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(src)} />
      </div>
    )
  }
  return <div className={cx(styles.art, className)} style={{ '--hue': hashHue(product.category.code) } as CSSProperties} aria-hidden="true">{product.name.slice(0, 1)}</div>
}

/** `hidePrice`: sin cine elegido no se muestra precio, porque cambia según el cine (menú de todos los cines). */
export default function ProductGrid({ products, onChoose, hidePrice = false, complexId = null }: { products: Product[]; onChoose: (product: Product) => void; hidePrice?: boolean; complexId?: string | null }) {
  const sorted = [...products].sort((a, b) => Number(b.available) - Number(a.available))
  return (
    <ul className={styles.grid} role="list">
      {sorted.map(product => (
        <li key={product.id} className={cx(styles.product, !product.available && styles.off)}>
          <ProductArt product={product} />
          <FavoriteButton kind="product" className={styles.favorite} size={17}
            item={{ id: product.id, name: product.name, complexId, imageUrl: product.imageUrl ?? null, categoryCode: product.category.code }} />
          <div className={styles.copy}>
            <h3>{product.name}</h3>
            <p>{product.description}</p>
            {!hidePrice && <strong>{product.rules.length ? 'Desde ' : ''}{formatMoney(fromPriceCents(product))}</strong>}
          </div>
          <button type="button" className={`btn btn-small ${product.available ? 'btn-primary' : 'btn-secondary'}`} disabled={!product.available}
            aria-label={product.available ? `Agregar ${product.name}` : `${product.name} agotado`} onClick={() => onChoose(product)}>
            {product.available ? <><Plus size={16} /> Agregar</> : 'Agotado'}
          </button>
        </li>
      ))}
    </ul>
  )
}
