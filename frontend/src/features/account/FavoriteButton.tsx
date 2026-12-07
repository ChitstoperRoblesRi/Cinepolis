/**
 * Corazón para guardar un cine o un alimento en favoritos. Solo los socios del Club con sesión iniciada pueden
 * guardarlos; a los demás se les avisa y se les ofrece entrar.
 */
import type { MouseEvent } from 'react'
import { Heart } from 'lucide-react'
import { useAppStore } from '@/app/stores/app'
import { toast } from '@/shared/feedback'
import { cx } from '@/shared/lib/cx'
import { openAccount } from './accountPrompt'
import { toggleFavoriteComplex, toggleFavoriteProduct, useMemberData, type FavoriteComplex, type FavoriteProduct } from './memberData'
import styles from './FavoriteButton.module.css'

type Props = { className?: string; size?: number } & (
  | { kind: 'complex'; item: FavoriteComplex }
  | { kind: 'product'; item: FavoriteProduct }
)

export const MEMBERS_ONLY = 'Solo los socios de Club Cinépolis con sesión iniciada pueden guardar favoritos.'

export default function FavoriteButton({ className, size = 18, ...favorite }: Props) {
  const email = useAppStore(state => state.session.kind === 'customer' ? state.session.email : null)
  const data = useMemberData(email)
  const saved = favorite.kind === 'complex'
    ? data.favoriteComplexes.some(item => item.id === favorite.item.id)
    : data.favoriteProducts.some(item => item.id === favorite.item.id)

  function toggle(event: MouseEvent) {
    event.preventDefault()
    event.stopPropagation()
    if (!email) {
      toast(MEMBERS_ONLY, 'info')
      openAccount('welcome')
      return
    }
    const now = favorite.kind === 'complex' ? toggleFavoriteComplex(email, favorite.item) : toggleFavoriteProduct(email, favorite.item)
    toast(now ? `${favorite.item.name} se guardó en tus favoritos.` : `${favorite.item.name} se quitó de tus favoritos.`, 'info')
  }

  return (
    <button type="button" className={cx(styles.heart, saved && styles.saved, className)} aria-pressed={saved}
      aria-label={saved ? `Quitar ${favorite.item.name} de favoritos` : `Guardar ${favorite.item.name} en favoritos`}
      title={email ? undefined : MEMBERS_ONLY} onClick={toggle}>
      <Heart size={size} aria-hidden="true" fill={saved ? 'currentColor' : 'none'} />
    </button>
  )
}
