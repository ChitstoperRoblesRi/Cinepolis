/**
 * Próximos estrenos, como la página «Próximamente» del sitio oficial: tarjetas con el cartel, la clasificación
 * y la fecha de estreno, de la más cercana a la más lejana. Sin cines elegidos muestra los de todos los complejos.
 * La API aún no publica la fecha de estreno: se toma la primera función programada (regla en `listMovies`).
 */
import { Link } from 'react-router'
import { CalendarDays, MapPin } from 'lucide-react'
import PosterArt from '@/shared/ui/PosterArt'
import RatingBadge from '@/shared/ui/RatingBadge'
import StateView from '@/shared/ui/StateView'
import ComplexName from '@/shared/ui/ComplexName'
import SynopsisButton from './SynopsisButton'
import { useMovies } from '@/app/queries'
import { useAppStore } from '@/app/stores/app'
import { durationLabel } from '@/domain/labels'
import { formatDate } from '@/shared/lib/datetime'
import styles from './ComingSoonView.module.css'

export default function ComingSoonView() {
  const selectedComplexes = useAppStore(state => state.selectedComplexes)
  const selectedComplexIds = useAppStore(state => state.selectedComplexIds)
  const askForComplexes = useAppStore(state => state.askForComplexes)
  const movies = useMovies(selectedComplexIds, 'coming-soon')
  const list = movies.data ?? []

  return (
    <div className="container page">
      <p className="eyebrow">Cartelera</p>
      <h1 className="page-title">Próximos estrenos</h1>
      <p className={`page-lead ${styles.where}`}>
        {selectedComplexes.length
          ? <><MapPin size={16} aria-hidden="true" /> {selectedComplexes.map((complex, index) => <span key={complex.id}>{index > 0 && ' · '}<ComplexName complex={complex} /></span>)}</>
          : <>Películas que se estrenan pronto en todos nuestros cines. <button type="button" className={styles.link} onClick={() => askForComplexes()}>Elige tu cine</button> para ver solo las de tu zona.</>}
      </p>

      <StateView loading={movies.isPending} error={movies.error} empty={!list.length} skeleton="cards" onRetry={() => void movies.refetch()}
        emptyTitle="Por ahora no hay estrenos programados" emptyText={selectedComplexes.length ? 'Prueba con otros cines o revisa la cartelera.' : 'Revisa la cartelera para ver lo que ya está en cines.'}>
        <p className={`muted ${styles.count}`}>{list.length} {list.length === 1 ? 'película' : 'películas'}</p>
        <ul className={styles.grid} role="list">
          {list.map(movie => (
            <li key={movie.id} className={`card ${styles.movie}`}>
              <Link to={`/peliculas/${movie.slug}?fecha=${movie.releaseDate}`} className={styles.posterLink} aria-label={`Ver ${movie.title}`}>
                <PosterArt title={movie.title} accent={movie.accent} src={movie.posterUrl} decorative />
                <span className={styles.date}><CalendarDays size={14} aria-hidden="true" /> {formatDate(movie.releaseDate, 'short')}</span>
              </Link>
              <div className={styles.info}>
                <h2><Link to={`/peliculas/${movie.slug}?fecha=${movie.releaseDate}`}>{movie.title}</Link></h2>
                <p className={styles.meta}>
                  <RatingBadge rating={movie.rating} />
                  <span>{[movie.genres[0], movie.durationMinutes ? durationLabel(movie.durationMinutes) : null].filter(Boolean).join(' · ')}</span>
                </p>
                <p className={styles.release}>Estreno: <strong>{formatDate(movie.releaseDate)}</strong></p>
                <SynopsisButton slug={movie.slug} title={movie.title} />
                <Link to={`/peliculas/${movie.slug}?fecha=${movie.releaseDate}`} className="btn btn-small btn-secondary">Ver detalles y horarios</Link>
              </div>
            </li>
          ))}
        </ul>
      </StateView>
    </div>
  )
}
