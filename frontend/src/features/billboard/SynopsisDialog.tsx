/**
 * «Ver sinopsis», como en cinepolis.com: ficha de la película en una ventana, sin salir de la página.
 * Cartel, clasificación, duración, género, sinopsis, dirección, reparto, formatos e idiomas, con accesos
 * a los horarios y al tráiler. Se abre desde cualquier tarjeta con `showSynopsis(slug)` y vive en `App`.
 */
import { useState } from 'react'
import { Link } from 'react-router'
import { CalendarDays, Clock, Play, Ticket } from 'lucide-react'
import BaseDialog from '@/shared/ui/BaseDialog'
import PosterArt from '@/shared/ui/PosterArt'
import RatingBadge from '@/shared/ui/RatingBadge'
import StateView from '@/shared/ui/StateView'
import TrailerDialog from './TrailerDialog'
import { useMovie } from '@/app/queries'
import { useAppStore } from '@/app/stores/app'
import { durationLabel } from '@/domain/labels'
import { formatDate } from '@/shared/lib/datetime'
import type { Movie } from '@/domain/models'
import styles from './SynopsisDialog.module.css'

/** Foto de una persona del reparto; sin foto (o si no carga), sus iniciales en un círculo. */
function PersonPhoto({ name, src }: { name: string; src: string | null }) {
  const [failed, setFailed] = useState<string | null>(null)
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0]!.toUpperCase()).join('')
  if (src && failed !== src) return <img className={styles.photo} src={src} alt="" loading="lazy" onError={() => setFailed(src)} />
  return <span className={styles.photo} aria-hidden="true">{initials}</span>
}

/** Personas de la película separadas por rol. */
export function castOf(movie: Movie) {
  return {
    directors: movie.cast.filter(person => person.role === 'director').map(person => person.name),
    actors: movie.cast.filter(person => person.role !== 'director').map(person => person.name)
  }
}

export default function SynopsisDialog() {
  const slug = useAppStore(state => state.synopsisSlug)
  const showSynopsis = useAppStore(state => state.showSynopsis)
  const close = () => showSynopsis(null)
  return (
    <BaseDialog open={slug !== null} label="Sinopsis" size="large" onClose={close} header={<h2>Sinopsis</h2>}>
      {slug && <SynopsisBody slug={slug} onClose={close} />}
    </BaseDialog>
  )
}

function SynopsisBody({ slug, onClose }: { slug: string; onClose: () => void }) {
  const movie = useMovie(slug)
  const [trailer, setTrailer] = useState(false)
  if (!movie.data) return <StateView loading={movie.isPending} error={movie.error} skeleton="block" onRetry={() => void movie.refetch()} />

  const data = movie.data
  const { directors, actors } = castOf(data)
  const roomTypes = (data.formats ?? []).filter(format => format.kind === 'room-type')
  const projections = (data.formats ?? []).filter(format => format.kind === 'projection')
  return (
    <div className={styles.body}>
      <PosterArt className={styles.poster} title={data.title} accent={data.accent} rating={data.rating.code} src={data.posterUrl} decorative />
      <div className={styles.copy}>
        <h3 className={styles.title}>{data.title}</h3>
        <p className={styles.meta}>
          <RatingBadge rating={data.rating} />
          <span><Clock size={14} aria-hidden="true" /> {durationLabel(data.durationMinutes)}</span>
          {data.genres.length > 0 && <span>{data.genres.join(', ')}</span>}
          <span><CalendarDays size={14} aria-hidden="true" /> Estreno: {data.releaseDate ? formatDate(data.releaseDate, 'short') : 'por confirmar'}</span>
        </p>
        <div className={styles.actions}>
          <Link to={`/peliculas/${data.slug}`} className="btn btn-primary" onClick={onClose}><Ticket size={17} /> Ver horarios</Link>
          {data.trailerUrl && <button type="button" className="btn btn-secondary" onClick={() => setTrailer(true)}><Play size={17} /> Ver tráiler</button>}
        </div>
        <section aria-label="Sinopsis">
          <p className={styles.synopsis}>{data.synopsis || 'Sinopsis disponible próximamente.'}</p>
        </section>
        <dl className={styles.facts}>
          <div><dt>Clasificación</dt><dd>{data.rating.code} · {data.rating.description}</dd></div>
          {roomTypes.length > 0 && (
            <div><dt>Salas</dt><dd className={styles.tags}>{roomTypes.map(format => <span key={format.code}>{format.name}</span>)}</dd></div>
          )}
          {projections.length > 0 && (
            <div><dt>Proyección</dt><dd className={styles.tags}>{projections.map(format => <span key={format.code}>{format.name}</span>)}</dd></div>
          )}
          {(data.languages ?? []).length > 0 && (
            <div><dt>Idiomas</dt><dd className={styles.tags}>{data.languages!.map(language => <span key={language.code}>{language.name}</span>)}</dd></div>
          )}
        </dl>
        {(directors.length > 0 || actors.length > 0) && (
          <section aria-labelledby="sinopsis-reparto">
            <h4 id="sinopsis-reparto" className={styles.castTitle}>Reparto</h4>
            <ul className={styles.cast} role="list">
              {data.cast.map(person => (
                <li key={`${person.role}-${person.name}`} className={styles.person}>
                  <PersonPhoto name={person.name} src={person.photoUrl ?? null} />
                  <strong>{person.name}</strong>
                  <small>{person.role === 'director' ? 'Dirección' : 'Actuación'}</small>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      <TrailerDialog movieId={data.id} title={data.title} url={data.trailerUrl} open={trailer} onClose={() => setTrailer(false)} />
    </div>
  )
}
