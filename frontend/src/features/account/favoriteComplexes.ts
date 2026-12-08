/**
 * Orden de los cines con favoritos del socio: las ciudades que tienen algún cine favorito van al inicio (por nombre) y,
 * dentro de cada ciudad, sus favoritos antes que los demás cines. El resto de las ciudades conserva su orden.
 */
import { useAppStore } from '@/app/stores/app'
import { useMemberData } from './memberData'

const NONE = new Set<string>()

/** Ids de los cines favoritos del socio con sesión; sin sesión, ninguno. */
export function useFavoriteComplexIds(): Set<string> {
  const email = useAppStore(state => state.session.kind === 'customer' ? state.session.email : null)
  const favorites = useMemberData(email).favoriteComplexes
  return favorites.length ? new Set(favorites.map(item => item.id)) : NONE
}

/** Ciudades (con sus cines) en el orden de favoritos. No cambia el orden de las ciudades sin favoritos. */
export function favoritesFirst<T extends { id: string }>(cities: [string, T[]][], favoriteIds: Set<string>): [string, T[]][] {
  if (!favoriteIds.size) return cities
  const withFavorites = (list: T[]) => list.some(item => favoriteIds.has(item.id))
  const sorted = cities.map(([city, list]): [string, T[]] =>
    [city, [...list].sort((a, b) => Number(favoriteIds.has(b.id)) - Number(favoriteIds.has(a.id)))])
  return [
    ...sorted.filter(([, list]) => withFavorites(list)).sort(([a], [b]) => a.localeCompare(b, 'es')),
    ...sorted.filter(([, list]) => !withFavorites(list))
  ]
}

/** Lista plana de cines con los favoritos primero (para el buscador). */
export function favoriteComplexesFirst<T extends { id: string }>(list: T[], favoriteIds: Set<string>): T[] {
  return favoriteIds.size ? [...list].sort((a, b) => Number(favoriteIds.has(b.id)) - Number(favoriteIds.has(a.id))) : list
}
