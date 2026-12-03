/**
 * Próximamente, como «Ver todo» de cinepolis.com: todo el catálogo por estrenarse (estrenos, reestrenos, eventos y
 * festivales) de todos los cines, sin importar el cine elegido. Primero las que ya tienen fecha, de la más cercana
 * a la más lejana, y después las que aún no tienen funciones. Se muestran por tandas y se pueden buscar.
 */
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { CalendarDays, Search, X } from 'lucide-react'
import PosterArt from '@/shared/ui/PosterArt'
import RatingBadge from '@/shared/ui/RatingBadge'
import StateView from '@/shared/ui/StateView'
import SynopsisButton from './SynopsisButton'
import { useUpcomingMovies } from '@/app/queries'
import { durationLabel } from '@/domain/labels'
import { formatDate } from '@/shared/lib/datetime'
import { normalizeText } from '@/shared/lib/text'
import styles from './ComingSoonView.module.css'

/** Tarjetas por tanda: el catálogo completo tiene cerca de 200 películas. */
const PAGE = 40

export default function ComingSoonView() {
  const movies = useUpcomingMovies()
  const [term, setTerm] = useState('')
  const [shown, setShown] = useState(PAGE)

  const query = normalizeText(term)
  const list = useMemo(() => (movies.data ?? []).filter(movie =>
    !query || normalizeText(`${movie.title} ${movie.genres.join(' ')}`).includes(query)), [movies.data, query])
  const visible = list.slice(0, shown)

  return (
    <div className="container page">
      <p className="eyebrow">Cartelera</p>
      <h1 className="page-title">Próximamente</h1>
      <p className="page-lead">Estrenos, reestrenos, eventos y festivales que llegarán a nuestros cines.</p>

      <div className={styles.tools}>
        <label className={styles.search}>
          <Search size={17} aria-hidden="true" />
          <span className="visually-hidden">Buscar en próximamente</span>
          <input value={term} onChange={event => { setTerm(event.target.value); setShown(PAGE) }} type="search" placeholder="Buscar película o género" autoComplete="off" />
          {term && <button type="button" className={styles.clear} aria-label="Borrar búsqueda" onClick={() => setTerm('')}><X size={14} /></button>}
        </label>
        {movies.data && <p className="muted" role="status">{list.length} {list.length === 1 ? 'película' : 'películas'}</p>}
      </div>

      <StateView loading={movies.isPending} error={movies.error} empty={!list.length} skeleton="cards" onRetry={() => void movies.refetch()}
        emptyTitle={term ? `No hay películas con «${term}»` : 'Por ahora no hay estrenos programados'} emptyText={term ? 'Prueba con otro nombre.' : 'Revisa la cartelera para ver lo que ya está en cines.'}>
        <ul className={styles.grid} role="list">
          {visible.map(movie => (
            <li key={movie.id} className={`card ${styles.movie}`}>
              <Link to={`/peliculas/${movie.slug}${movie.releaseDate ? `?fecha=${movie.releaseDate}` : ''}`} className={styles.posterLink} aria-label={`Ver ${movie.title}`}>
                <PosterArt title={movie.title} accent={movie.accent} src={movie.posterUrl} decorative />
                {movie.releaseDate && <span className={styles.date}><CalendarDays size={14} aria-hidden="true" /> {formatDate(movie.releaseDate, 'short')}</span>}
                {movie.stage === 'presale' && <span className={styles.presale}>Preventa</span>}
              </Link>
              <div className={styles.info}>
                <h2><Link to={`/peliculas/${movie.slug}`}>{movie.title}</Link></h2>
                <p className={styles.meta}>
                  <RatingBadge rating={movie.rating} />
                  <span>{[movie.genres[0], movie.durationMinutes ? durationLabel(movie.durationMinutes) : null].filter(Boolean).join(' · ')}</span>
                </p>
                <p className={styles.release}>{movie.releaseDate ? <>Estreno: <strong>{formatDate(movie.releaseDate)}</strong></> : 'Fecha por confirmar'}</p>
                <SynopsisButton slug={movie.slug} title={movie.title} />
              </div>
            </li>
          ))}
        </ul>
        {list.length > shown && (
          <div className={styles.more}>
            <button type="button" className="btn btn-secondary" onClick={() => setShown(shown + PAGE)}>Mostrar más ({list.length - shown})</button>
          </div>
        )}
      </StateView>
    </div>
  )
}
