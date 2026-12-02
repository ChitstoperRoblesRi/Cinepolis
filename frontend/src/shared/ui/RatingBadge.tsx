/** Clasificación de la película con su color (de verde a rojo según la edad; gris si aún no se asigna). */
import type { Rating } from '@/domain/models'
import { cx } from '@/shared/lib/cx'

export default function RatingBadge({ rating, className }: { rating: Rating; className?: string }) {
  return (
    <span className={cx('badge badge-rating', className)} data-rating={rating.code} title={rating.description}>
      {rating.code}
      <span className="visually-hidden">: {rating.description}</span>
    </span>
  )
}
