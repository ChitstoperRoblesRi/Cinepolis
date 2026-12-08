/**
 * «En otros días»: películas que ya se estrenaron y siguen en proyección, sin funciones el día elegido pero sí más
 * adelante, cada una con su próxima fecha. Va debajo de la cartelera del día. Las que aún no se estrenan van en
 * «Próximamente» (`useUpcomingMovies`) y aquí se omiten para no repetirlas.
 */
import { Link } from 'react-router'
import { CalendarDays } from 'lucide-react'
import PosterArt from '@/shared/ui/PosterArt'
import SynopsisButton from './SynopsisButton'
import { useMovieDates, useUpcomingMovies } from '@/app/queries'
import { formatDate } from '@/shared/lib/datetime'
import type { Movie } from '@/domain/models'
import styles from './UpcomingMovies.module.css'

interface Props {
  movies: Movie[]
  complexIds: string[]
  /** Día elegido (YYYY-MM-DD). */
  date: string
  /** Películas que ya se muestran ese día. */
  shownIds: Set<string>
}

const NONE = new Set<string>()

/** Primera fecha posterior al día elegido de cada película que no se muestra ese día ni está por estrenarse. */
export function upcomingAfter(movies: Movie[], datesByMovie: Record<string, string[]>, date: string, shownIds: Set<string>,
  unreleasedIds: Set<string> = NONE) {
  return movies
    .filter(movie => !shownIds.has(movie.id) && !unreleasedIds.has(movie.id))
    .flatMap(movie => {
      const next = datesByMovie[movie.id]?.find(day => day > date)
      return next ? [{ movie, next }] : []
    })
    .sort((a, b) => a.next.localeCompare(b.next) || a.movie.title.localeCompare(b.movie.title))
}

export default function UpcomingMovies({ movies, complexIds, date, shownIds }: Props) {
  const dates = useMovieDates(complexIds)
  const upcoming = useUpcomingMovies()
  const unreleased = new Set((upcoming.data ?? []).map(movie => movie.id))
  const list = upcomingAfter(movies, dates.data ?? {}, date, shownIds, unreleased)
  if (!list.length) return null
  return (
    <section className={styles.section} aria-labelledby="proximas-funciones">
      <h2 id="proximas-funciones"><CalendarDays size={22} aria-hidden="true" /> En otros días</h2>
      <p className="muted">Ya están en cartelera y no tienen funciones el {formatDate(date)}, pero sí en próximos días.</p>
      <ul className={styles.grid} role="list">
        {list.map(({ movie, next }) => (
          <li key={movie.id}>
            <Link to={`/peliculas/${movie.slug}?fecha=${next}`} className={styles.card}>
              <PosterArt title={movie.title} accent={movie.accent} rating={movie.rating.code} src={movie.posterUrl} decorative />
              <strong>{movie.title}</strong>
              <span className={styles.when}>Desde el {formatDate(next, 'short')}</span>
            </Link>
            <SynopsisButton slug={movie.slug} title={movie.title} />
          </li>
        ))}
      </ul>
    </section>
  )
}
