/**
 * Consultas al servidor con caché (TanStack Query). Las vistas usan estos hooks
 * y nunca llaman a los puertos directamente para leer datos.
 */
import { keepPreviousData, useQueries, useQuery } from '@tanstack/react-query'
import type { MovieStage } from '@/domain/models'
import { useServices } from './services'
import { useAppStore } from './stores/app'
import { mergeCatalogs } from '@/features/food/browse'

export const keys = {
  movies: (complexIds: string[], stage?: MovieStage, special?: boolean) => ['movies', complexIds, stage ?? 'all', special ?? 'all'] as const,
  popularMovies: (complexIds: string[], limit: number) => ['movies', 'popular', complexIds, limit] as const,
  movie: (slug: string) => ['movie', slug] as const,
  screenings: (complexIds: string[], date: string, movieId?: string) => ['screenings', complexIds, date, movieId ?? 'all'] as const,
  screeningDates: (movieId: string, complexIds: string[]) => ['screening-dates', movieId, complexIds] as const,
  screening: (id: string) => ['screening', id] as const,
  movieDates: (complexIds: string[]) => ['movie-dates', complexIds] as const,
  complexFormats: () => ['complex-formats'] as const,
  upcoming: () => ['upcoming'] as const,
  banners: (complexIds: string[]) => ['banners', complexIds] as const,
  products: (complexId: string) => ['products', complexId] as const,
  purchases: () => ['purchases'] as const,
  purchase: (id: string) => ['purchase', id] as const,
  promotions: (complexIds: string[]) => ['promotions', [...complexIds].sort().join(',')] as const,
  clubProgram: () => ['club-program'] as const,
  club: (email: string | null) => ['club', email] as const,
  clubBenefits: (email: string | null) => ['club-benefits', email] as const,
  home: () => ['home'] as const,
  page: (slug: string) => ['page', slug] as const,
  faq: () => ['faq'] as const
}

export function useMovies(complexIds: string[], stage?: MovieStage) {
  const { catalog } = useServices()
  return useQuery({
    queryKey: keys.movies(complexIds, stage),
    queryFn: ({ signal }) => catalog.listMovies({ complexIds, stage }, signal),
    placeholderData: keepPreviousData
  })
}

/** Las más vistas en los cines indicados (o en todos si no hay). Se refresca cada 10 minutos. */
export function usePopularMovies(complexIds: string[], limit = 5) {
  const { catalog } = useServices()
  return useQuery({
    queryKey: keys.popularMovies(complexIds, limit),
    queryFn: ({ signal }) => catalog.listMovies({ complexIds, sort: 'popularity', limit }, signal),
    staleTime: 10 * 60_000,
    placeholderData: keepPreviousData
  })
}

export function useMovie(slug: string) {
  const { catalog } = useServices()
  return useQuery({
    queryKey: keys.movie(slug),
    queryFn: ({ signal }) => catalog.getMovie(slug, signal)
  })
}

export function useScreenings(complexIds: string[], date: string, movieId?: string) {
  const { catalog } = useServices()
  return useQuery({
    queryKey: keys.screenings(complexIds, date, movieId),
    queryFn: ({ signal }) => catalog.listScreenings({ complexIds, date, movieId }, signal),
    enabled: Boolean(date) && complexIds.length > 0,
    placeholderData: keepPreviousData,
    // La ocupación cambia con las ventas: se refresca cada minuto mientras la vista está abierta.
    refetchInterval: 60_000
  })
}

/** Fechas con funciones de cada película en esos cines: sirve para mostrar las que se proyectan otros días. */
export function useMovieDates(complexIds: string[]) {
  const { catalog } = useServices()
  return useQuery({
    queryKey: keys.movieDates(complexIds),
    queryFn: ({ signal }) => catalog.listMovieDates(complexIds, signal),
    enabled: complexIds.length > 0
  })
}

/** Próximos estrenos de todos los cines (no depende del cine elegido). */
export function useUpcomingMovies() {
  const { catalog } = useServices()
  return useQuery({ queryKey: keys.upcoming(), queryFn: ({ signal }) => catalog.listUpcoming(signal), staleTime: 10 * 60_000 })
}

/** Anuncios del carrusel para los cines elegidos (o los generales). Si fallan, el carrusel sigue solo con películas. */
export function useBanners(complexIds: string[]) {
  const { content } = useServices()
  return useQuery({ queryKey: keys.banners(complexIds), queryFn: ({ signal }) => content.listBanners(complexIds, signal), staleTime: 5 * 60_000, retry: 1 })
}

/** Tipos de sala de cada cine. Se deducen de la cartelera completa, así que se piden una vez cada 10 minutos. */
export function useComplexFormats() {
  const { catalog } = useServices()
  return useQuery({
    queryKey: keys.complexFormats(),
    queryFn: ({ signal }) => catalog.listComplexFormats(signal),
    staleTime: 10 * 60_000
  })
}

/** Fechas con funciones de una película; con `null`, las de toda la cartelera de esos cines. `undefined` espera. */
export function useScreeningDates(movieId: string | null | undefined, complexIds: string[]) {
  const { catalog } = useServices()
  return useQuery({
    queryKey: keys.screeningDates(movieId ?? '*', complexIds),
    queryFn: ({ signal }) => catalog.listScreeningDates(movieId ?? null, complexIds, signal),
    enabled: movieId !== undefined && complexIds.length > 0,
    refetchInterval: 60_000
  })
}

export function useScreening(id: string) {
  const { catalog } = useServices()
  return useQuery({
    queryKey: keys.screening(id),
    queryFn: ({ signal }) => catalog.getScreening(id, signal)
  })
}

export function useProducts(complexId: string | null) {
  const { food } = useServices()
  return useQuery({
    queryKey: keys.products(complexId ?? ''),
    queryFn: ({ signal }) => food.listProducts(complexId!, signal),
    enabled: Boolean(complexId)
  })
}

/**
 * Menú de varios cines juntos (Dulcería sin cine elegido). Usa la misma caché que `useProducts`,
 * así que al elegir uno de esos cines su menú ya está descargado. Espera a todos para no reordenar la lista.
 */
export function useProductsIn(complexIds: string[]) {
  const { food } = useServices()
  return useQueries({
    queries: complexIds.map(complexId => ({
      queryKey: keys.products(complexId),
      queryFn: ({ signal }: { signal: AbortSignal }) => food.listProducts(complexId, signal)
    })),
    combine: results => {
      const loaded = results.flatMap((result, i) => result.data ? [{ complexId: complexIds[i]!, products: result.data }] : [])
      const settled = results.every(result => !result.isPending)
      // El menú de cada cine tarda varios segundos: se muestra en cuanto responde el primero y se completa con los demás.
      return {
        ...mergeCatalogs(loaded),
        isPending: !settled && !loaded.length,
        loadingMore: !settled && loaded.length > 0,
        // Solo es error si ningún cine respondió.
        error: settled && !loaded.length ? results.find(result => result.error)?.error ?? null : null,
        refetch: () => Promise.all(results.map(result => result.refetch()))
      }
    }
  })
}

export function useMyPurchases() {
  const { checkout } = useServices()
  return useQuery({ queryKey: keys.purchases(), queryFn: ({ signal }) => checkout.listMyPurchases(signal), staleTime: 0 })
}

const inProcess = (status: string | undefined) => status === 'payment-pending' || status === 'refund-pending'

export function usePurchase(id: string) {
  const { checkout } = useServices()
  return useQuery({
    queryKey: keys.purchase(id),
    queryFn: ({ signal }) => checkout.getPurchase(id, signal),
    staleTime: 0,
    // Mientras el pago o el reembolso están en proceso se consulta su estado. Ya confirmada, el comprobante (y su QR)
    // no se vuelve a pedir al regresar a la pestaña.
    refetchInterval: query => inProcess(query.state.data?.status) ? 1500 : false,
    refetchOnWindowFocus: query => inProcess(query.state.data?.status)
  })
}

/** Promociones vigentes: las generales y las de estos cines (sin cines, solo las generales). */
export function usePromotions(complexIds: string[]) {
  const { content } = useServices()
  return useQuery({ queryKey: keys.promotions(complexIds), queryFn: ({ signal }) => content.listPromotions(complexIds, signal), staleTime: 5 * 60_000 })
}

export function useClubProgram() {
  const { club } = useServices()
  return useQuery({ queryKey: keys.clubProgram(), queryFn: ({ signal }) => club.getProgram(signal), staleTime: 10 * 60_000 })
}

/** Membresía del socio con sesión iniciada. Cambia con cada compra, así que siempre se vuelve a pedir. */
export function useClubMembership() {
  const { club } = useServices()
  const email = useAppStore(state => state.session.email)
  return useQuery({ queryKey: keys.club(email), queryFn: ({ signal }) => club.getMembership(signal), enabled: Boolean(email), staleTime: 0 })
}

export function useClubMemberBenefits() {
  const { club } = useServices()
  const email = useAppStore(state => state.session.email)
  return useQuery({
    queryKey: keys.clubBenefits(email),
    queryFn: ({ signal }) => club.listMemberBenefits?.(signal) ?? [],
    enabled: Boolean(email) && typeof club.listMemberBenefits === 'function',
    retry: false
  })
}

export function useHome() {
  const { content } = useServices()
  return useQuery({ queryKey: keys.home(), queryFn: ({ signal }) => content.getHome(signal), staleTime: 5 * 60_000 })
}

export function usePage(slug: string) {
  const { content } = useServices()
  return useQuery({
    queryKey: keys.page(slug),
    queryFn: ({ signal }) => content.getPage(slug, signal),
    staleTime: 10 * 60_000
  })
}

export function useFaq() {
  const { content } = useServices()
  return useQuery({ queryKey: keys.faq(), queryFn: ({ signal }) => content.getFaq(signal), staleTime: 10 * 60_000 })
}
