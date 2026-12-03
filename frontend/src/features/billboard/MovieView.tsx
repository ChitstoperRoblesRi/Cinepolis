import { useEffect, useState, type CSSProperties } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import { ArrowLeft, Clock, Film, MapPin, Play } from 'lucide-react'
import DateStrip from './DateStrip'
import ShowtimeGroups from './ShowtimeGroups'
import FilterButton from './FilterButton'
import TrailerDialog from './TrailerDialog'
import UpcomingRow from './UpcomingRow'
import { castOf } from './SynopsisDialog'
import { matchesFilters, useQueryParam, useScreeningFilters } from './filters'
import { useScheduleDays } from './dates'
import PosterArt from '@/shared/ui/PosterArt'
import StateView from '@/shared/ui/StateView'
import RatingBadge from '@/shared/ui/RatingBadge'
import { useMovie, useScreeningDates, useScreenings } from '@/app/queries'
import { appStore, useAppStore } from '@/app/stores/app'
import { STAGE_LABELS, durationLabel } from '@/domain/labels'
import { formatDate } from '@/shared/lib/datetime'
import type { Screening } from '@/domain/models'
import ComplexName from '@/shared/ui/ComplexName'
import styles from './MovieView.module.css'

export default function MovieView() {
  const { slug = '' } = useParams()
  const selectedComplexes = useAppStore(state => state.selectedComplexes)
  // Con un cine destacado en la barra, solo sus funciones.
  const selectedComplexIds = useAppStore(state => state.viewComplexIds)
  const askForComplexes = useAppStore(state => state.askForComplexes)
  const navigate = useNavigate()
  const movie = useMovie(slug)
  const movieId = movie.data?.id
  const dates = useScreeningDates(movieId, selectedComplexIds)
  const { today, days, timeZone } = useScheduleDays(dates.data)
  const [date, setDate] = useQueryParam('fecha', today)
  const screenings = useScreenings(selectedComplexIds, date, movieId)
  const filterState = useScreeningFilters()
  const shown = (screenings.data ?? []).filter(item => matchesFilters(item, filterState.filters, timeZone))
  const hasComplexes = selectedComplexIds.length > 0
  const [trailerOpen, setTrailerOpen] = useState(false)

  // Si el día elegido no tiene funciones, se salta al primero disponible.
  useEffect(() => {
    const available = dates.data
    if (available?.length && !available.includes(date)) setDate(available[0]!)
  }, [dates.data, date, setDate])

  const title = movie.data?.title
  useEffect(() => {
    if (title) document.title = `${title} · Cinépolis`
  }, [title])

  // Al entrar por un enlace directo sin cine elegido, se pide el cine para mostrar horarios.
  useEffect(() => {
    if (!appStore.getState().selectedComplexIds.length) appStore.getState().askForComplexes()
  }, [])

  const pick = (screening: Screening) => { void navigate(`/compra/${screening.id}`) }

  // «Volver» regresa a la página anterior, salvo que no haya una propia del sitio o se llegue al salir
  // de una compra: ahí lleva al inicio, para no regresar a la compra abandonada.
  const location = useLocation()
  const fromCheckout = (location.state as { fromCheckout?: boolean } | null)?.fromCheckout === true
  const goBack = () => { void (fromCheckout || location.key === 'default' ? navigate('/') : navigate(-1)) }

  if (!movie.data) {
    return (
      <div className={styles.moviePage}>
        <div className="container page">
          <StateView loading={movie.isPending} error={movie.error} skeleton="block" onRetry={() => void movie.refetch()} />
        </div>
      </div>
    )
  }

  const data = movie.data
  const { directors, actors } = castOf(data)
  const roomTypes = (data.formats ?? []).filter(format => format.kind === 'room-type')
  const projections = (data.formats ?? []).filter(format => format.kind === 'projection')
  const languages = data.languages ?? []

  return (
    <div className={styles.moviePage}>
      <section className={styles.hero} style={{ '--accent-movie': data.accent } as CSSProperties}>
        <div className={`container ${styles.heroInner}`}>
          <button type="button" className={styles.back} onClick={goBack}><ArrowLeft size={18} /> Volver</button>
          <div className={styles.heroGrid}>
            <PosterArt title={data.title} accent={data.accent} rating={data.rating.code} src={data.posterUrl} />
            <div className={styles.copy}>
              <span className="badge">{data.isSpecialEvent ? 'Evento especial' : STAGE_LABELS[data.stage]}</span>
              <h1>{data.title}</h1>
              <p className={styles.meta}>
                <RatingBadge rating={data.rating} />
                <span>{data.genres.join(', ')}</span>
                <span><Clock size={15} aria-hidden="true" /> {durationLabel(data.durationMinutes)}</span>
                <span>Estreno: {data.releaseDate ? formatDate(data.releaseDate, 'short') : 'por confirmar'}</span>
              </p>
              <p className={styles.synopsis}>{data.synopsis}</p>
              {!data.trailerUrl && <p className={styles.trailerNote}><Film size={16} aria-hidden="true" /> Tráiler disponible próximamente.</p>}
              <div className={styles.actions}>
                <a href="#horarios" className="btn btn-primary">Ver horarios</a>
                {data.trailerUrl && <button type="button" className="btn btn-secondary" onClick={() => setTrailerOpen(true)}><Play size={17} /> Ver tráiler</button>}
              </div>
            </div>
            <dl className={styles.facts}>
              <div><dt>Clasificación</dt><dd><RatingBadge rating={data.rating} /> {data.rating.description}</dd></div>
              <div><dt>Duración</dt><dd>{durationLabel(data.durationMinutes)}</dd></div>
              <div><dt>Estreno</dt><dd>{data.releaseDate ? formatDate(data.releaseDate) : 'Fecha por confirmar'}</dd></div>
              <div><dt>Género</dt><dd>{data.genres.join(', ')}</dd></div>
              {directors.length > 0 && <div><dt>Dirección</dt><dd>{directors.join(', ')}</dd></div>}
              {actors.length > 0 && <div><dt>Reparto</dt><dd>{actors.join(', ')}</dd></div>}
              {roomTypes.length > 0 && <div><dt>Salas</dt><dd className={styles.tags}>{roomTypes.map(format => <span key={format.code}>{format.name}</span>)}</dd></div>}
              {projections.length > 0 && <div><dt>Proyección</dt><dd className={styles.tags}>{projections.map(format => <span key={format.code}>{format.name}</span>)}</dd></div>}
              {languages.length > 0 && <div><dt>Idiomas</dt><dd className={styles.tags}>{languages.map(language => <span key={language.code}>{language.name}</span>)}</dd></div>}
            </dl>
            <TrailerDialog title={data.title} url={data.trailerUrl} open={trailerOpen} onClose={() => setTrailerOpen(false)} />
          </div>
        </div>
      </section>

      <section className={`container ${styles.schedule}`} aria-labelledby="horarios">
        <div className={styles.scheduleHead}>
          <h2 id="horarios">Horarios</h2>
          {hasComplexes && (
            <p className={styles.where}><MapPin size={15} aria-hidden="true" /> {selectedComplexes.map((complex, index) => <span key={complex.id}>{index > 0 && ' · '}<ComplexName complex={complex} /></span>)}
              <button type="button" className={styles.link} onClick={() => askForComplexes()}>Cambiar</button>
            </p>
          )}
        </div>
        {!hasComplexes
          ? (
            <div className={`card ${styles.choose}`}>
              <MapPin size={30} aria-hidden="true" />
              <h3>Elige un cine para ver los horarios</h3>
              <p className="muted">Puedes elegir varios cines de una misma ciudad para comparar.</p>
              <button type="button" className="btn btn-primary" onClick={() => askForComplexes()}>Elegir cines</button>
            </div>
          )
          : (
            <StateView loading={dates.isPending} error={dates.error} empty={!dates.data?.length} skeleton="rows" onRetry={() => void dates.refetch()}
              emptyTitle={data.stage === 'coming-soon' ? 'Aún no hay venta de boletos' : 'Sin funciones en tus cines'}
              emptyText={data.stage === 'coming-soon' ? (data.releaseDate ? `Estreno el ${formatDate(data.releaseDate)}.` : 'Fecha de estreno por confirmar.') : 'Elige otros cines en la barra superior o con el botón Cambiar.'}>
              <div className={`card ${styles.scheduleCard}`}>
                <div className={styles.dateRow}>
                  <DateStrip value={date} onChange={setDate} days={days} today={today} available={dates.data ?? []} />
                  <FilterButton screenings={screenings.data ?? []} timeZone={timeZone} state={filterState} />
                </div>
                <StateView loading={screenings.isPending} error={screenings.error} empty={!shown.length} skeleton="rows"
                  emptyTitle={filterState.activeCount && screenings.data?.length ? 'Ninguna función cumple estos filtros' : 'No quedan funciones este día'}
                  emptyText={filterState.activeCount && screenings.data?.length ? 'Desmarca algún filtro o prueba con otra fecha.' : undefined}
                  onRetry={() => void screenings.refetch()}>
                  <ShowtimeGroups screenings={shown} onPick={pick} />
                </StateView>
              </div>
            </StateView>
          )}
      </section>

      {/* Como en cinepolis.com, bajo los horarios: lo que viene a todos los cines. */}
      <div className="container">
        <UpcomingRow excludeId={data.id} />
      </div>
    </div>
  )
}
