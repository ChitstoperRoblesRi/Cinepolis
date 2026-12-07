/**
 * Especiales: eventos y funciones especiales (conciertos, anime, maratones, preventas de evento). Son las películas que la
 * base marca con `es_especial` o en la categoría «Evento», de todos los cines: las que ya tienen funciones y las que vienen.
 */
import { useMemo } from 'react'
import { Link } from 'react-router'
import { CalendarDays, Sparkles } from 'lucide-react'
import PosterArt from '@/shared/ui/PosterArt'
import RatingBadge from '@/shared/ui/RatingBadge'
import StateView from '@/shared/ui/StateView'
import SynopsisButton from './SynopsisButton'
import { useMovies, useUpcomingMovies } from '@/app/queries'
import { durationLabel } from '@/domain/labels'
import { formatDate } from '@/shared/lib/datetime'
import type { Movie } from '@/domain/models'
import styles from './ComingSoonView.module.css'

const ALL: string[] = []

export default function SpecialsView() {
  const showing = useMovies(ALL)
  const upcoming = useUpcomingMovies()
  const list = useMemo(() => {
    const seen = new Set<string>()
    const now = (showing.data ?? []).filter(movie => movie.isSpecialEvent).map(movie => ({ movie, soon: false }))
    const later = (upcoming.data ?? []).filter(movie => movie.isSpecialEvent).map(movie => ({ movie, soon: true }))
    return [...now, ...later].filter(({ movie }) => !seen.has(movie.id) && seen.add(movie.id))
  }, [showing.data, upcoming.data])

  return (
    <div className="container page">
      <p className="eyebrow">Cartelera</p>
      <h1 className="page-title">Especiales</h1>
      <p className="page-lead">Conciertos, eventos, maratones y funciones únicas en nuestras salas. Cupo limitado: compra con anticipación.</p>

      <StateView loading={showing.isPending || upcoming.isPending} error={showing.error ?? upcoming.error} empty={!list.length} skeleton="cards"
        emptyTitle="Por ahora no hay eventos especiales" emptyText="Revisa la cartelera o los próximos estrenos." onRetry={() => { void showing.refetch(); void upcoming.refetch() }}>
        <ul className={styles.grid} role="list">
          {list.map(({ movie, soon }) => <Special key={movie.id} movie={movie} soon={soon} />)}
        </ul>
      </StateView>
      <p className={styles.more}><Link to="/proximamente" className="btn btn-secondary">Ver todos los próximos estrenos</Link></p>
    </div>
  )
}

function Special({ movie, soon }: { movie: Movie; soon: boolean }) {
  return (
    <li className={`card ${styles.movie}`}>
      <Link to={`/peliculas/${movie.slug}${soon && movie.releaseDate ? `?fecha=${movie.releaseDate}` : ''}`} className={styles.posterLink} aria-label={`Ver ${movie.title}`}>
        <PosterArt title={movie.title} accent={movie.accent} src={movie.posterUrl} decorative />
        <span className={styles.date}>{soon && movie.releaseDate
          ? <><CalendarDays size={14} aria-hidden="true" /> {formatDate(movie.releaseDate, 'short')}</>
          : <><Sparkles size={14} aria-hidden="true" /> En cartelera</>}</span>
      </Link>
      <div className={styles.info}>
        <h2><Link to={`/peliculas/${movie.slug}`}>{movie.title}</Link></h2>
        <p className={styles.meta}>
          <RatingBadge rating={movie.rating} />
          <span>{['Evento especial', movie.durationMinutes ? durationLabel(movie.durationMinutes) : null].filter(Boolean).join(' · ')}</span>
        </p>
        <SynopsisButton slug={movie.slug} title={movie.title} />
      </div>
    </li>
  )
}
