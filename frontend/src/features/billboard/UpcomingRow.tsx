/**
 * Fila «Próximamente» con «Ver todo», como en cinepolis.com: el catálogo de próximos estrenos de todos los cines.
 * Va en el inicio (con las preventas y eventos sin funciones ese día) y al final de la ficha de la película.
 */
import { Link } from 'react-router'
import { ArrowRight } from 'lucide-react'
import PosterArt from '@/shared/ui/PosterArt'
import SynopsisButton from './SynopsisButton'
import { useUpcomingMovies } from '@/app/queries'
import { formatDate } from '@/shared/lib/datetime'
import type { Movie } from '@/domain/models'
import styles from './UpcomingRow.module.css'

interface Props {
  /** Películas que se agregan después del catálogo, sin repetir (preventas y eventos). */
  extra?: Movie[]
  /** Película que no se repite en la fila (la de la ficha). */
  excludeId?: string
  title?: string
  limit?: number
}

const NONE: Movie[] = []

export default function UpcomingRow({ extra = NONE, excludeId, title = 'Próximamente', limit = 12 }: Props) {
  const upcoming = useUpcomingMovies()
  const seen = new Set<string>(excludeId ? [excludeId] : [])
  const list = [...(upcoming.data ?? []), ...extra].filter(movie => !seen.has(movie.id) && Boolean(seen.add(movie.id))).slice(0, limit)
  if (!list.length) return null
  return (
    <section className="section" aria-labelledby="proximamente">
      <div className="section-head">
        <h2 id="proximamente">{title}</h2>
        <Link to="/proximamente" className="btn btn-small btn-secondary">Ver todo <ArrowRight size={16} /></Link>
      </div>
      <ul className={styles.posters} role="list">
        {list.map(movie => (
          <li key={movie.id}>
            <Link to={`/peliculas/${movie.slug}`} className={styles.card}>
              <PosterArt title={movie.title} accent={movie.accent} rating={movie.rating.code} src={movie.posterUrl} decorative />
              <span className={styles.title}>{movie.title}</span>
              <span className={styles.meta}>
                {movie.isSpecialEvent ? 'Evento · ' : movie.stage === 'presale' ? 'Preventa · ' : 'Estreno · '}
                {movie.releaseDate ? formatDate(movie.releaseDate, 'short') : 'Fecha por confirmar'}
              </span>
            </Link>
            <SynopsisButton slug={movie.slug} title={movie.title} />
          </li>
        ))}
      </ul>
    </section>
  )
}
