import { useMemo } from 'react'
import { Link } from 'react-router'
import { ArrowRight, MapPin, Sparkles } from 'lucide-react'
import HeroCarousel from './HeroCarousel'
import DateStrip from '@/features/billboard/DateStrip'
import { useScheduleDays } from '@/features/billboard/dates'
import FilterButton from '@/features/billboard/FilterButton'
import UpcomingMovies from '@/features/billboard/UpcomingMovies'
import SynopsisButton from '@/features/billboard/SynopsisButton'
import { matchesFilters, useQueryParam, useScreeningFilters } from '@/features/billboard/filters'
import PosterArt from '@/shared/ui/PosterArt'
import StateView from '@/shared/ui/StateView'
import { useHome, useMovies, useScreeningDates, useScreenings } from '@/app/queries'
import { useAppStore } from '@/app/stores/app'
import { STAGE_LABELS } from '@/domain/labels'
import { formatDate } from '@/shared/lib/datetime'
import { toast } from '@/shared/feedback'
import { cx } from '@/shared/lib/cx'
import styles from './HomeView.module.css'

/** Los tipos de sala primero y la proyección (3D) al final. */
const byProjectionLast = (a: string, b: string) => Number(a === '3D') - Number(b === '3D')

/** `code` es el del tipo de sala en los filtros de la cartelera (`?sala=`). */
const EXPERIENCES = [
  { code: 'imax', name: 'IMAX', text: 'Pantalla gigante y sonido de alta precisión.' },
  { code: 'macro-xe', name: 'Macro XE', text: 'Pantalla de pared a pared con audio envolvente.' },
  { code: '4dx', name: '4DX', text: 'Movimiento, viento y efectos sincronizados con la película.' },
  { code: 'vip', name: 'VIP', text: 'Butacas reclinables y servicio a tu lugar.' },
  { code: 'junior', name: 'Junior', text: 'Salas pensadas para los más pequeños.' }
]

export default function HomeView() {
  const selectedComplexes = useAppStore(state => state.selectedComplexes)
  const selectedComplexIds = useAppStore(state => state.selectedComplexIds)
  const browseComplexIds = useAppStore(state => state.browseComplexIds)
  const askForComplexes = useAppStore(state => state.askForComplexes)
  const complexes = useAppStore(state => state.complexes)
  const home = useHome()
  const movies = useMovies(selectedComplexIds)
  const comingSoon = useMovies(selectedComplexIds, 'coming-soon')
  // Sin cines elegidos se muestra lo que hay en todos los complejos.
  const available = useScreeningDates(null, browseComplexIds)
  const { today, days, timeZone } = useScheduleDays(available.data)
  const [date, setDate] = useQueryParam('fecha', today)
  const screenings = useScreenings(browseComplexIds, date)
  const filterState = useScreeningFilters()
  const { filters, activeCount } = filterState

  const featured = useMemo(() => {
    const ids = home.data?.featuredMovieIds ?? []
    return ids.map(id => movies.data?.find(movie => movie.id === id)).filter(movie => movie !== undefined)
  }, [home.data, movies.data])

  /** Funciones del día por película: cuántas hay y en qué formatos especiales (sin VIP: es el tipo de cine, no una experiencia de la película). */
  const daily = useMemo(() => {
    const byMovie = new Map<string, { count: number; formats: Set<string> }>()
    for (const screening of screenings.data ?? []) {
      if (screening.status === 'closed' || screening.status === 'cancelled') continue
      if (!matchesFilters(screening, filters, timeZone)) continue
      const entry = byMovie.get(screening.movieId) ?? { count: 0, formats: new Set<string>() }
      entry.count++
      if (screening.room.type.code !== 'traditional' && screening.room.type.code !== 'vip') entry.formats.add(screening.room.type.name)
      if (screening.projection.code !== '2d') entry.formats.add(screening.projection.name)
      byMovie.set(screening.movieId, entry)
    }
    return byMovie
  }, [screenings.data, filters, timeZone])
  const showing = (movies.data ?? []).filter(movie => daily.has(movie.id)).map(movie => ({ movie, ...daily.get(movie.id)! }))
  // Próximos estrenos y, sin repetir, preventas y eventos sin funciones ese día.
  const upcoming = useMemo(() => {
    const extra = (movies.data ?? []).filter(movie => (movie.isSpecialEvent || movie.stage === 'presale') && !daily.has(movie.id))
    const seen = new Set<string>()
    return [...(comingSoon.data ?? []), ...extra].filter(movie => !seen.has(movie.id) && Boolean(seen.add(movie.id))).slice(0, 12)
  }, [comingSoon.data, movies.data, daily])

  /** Experiencias: el selector muestra solo los cines con ese tipo de sala y luego la cartelera filtrada. */
  function openExperience(experience: typeof EXPERIENCES[number]) {
    const only = complexes
      .filter(complex => complex.formats.some(format => format.code === experience.code) || (experience.code === 'vip' && complex.kind === 'vip'))
      .map(complex => complex.id)
    if (!only.length) {
      toast(`Por ahora ningún cine tiene funciones en ${experience.name}.`)
      return
    }
    askForComplexes(`/cartelera?sala=${experience.code}`, { only, reason: `Solo mostramos los cines con salas ${experience.name}.` })
  }

  const names = selectedComplexes.map(complex => complex.name)
  const where = !names.length ? null : names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} y ${names.at(-1)}`
  const dateQuery = date === today ? '' : `?fecha=${date}`
  const highlights = home.data?.highlights ?? []

  return (
    <div>
      <StateView loading={home.isPending || movies.isPending} error={home.error ?? movies.error} skeleton="block" className={styles.heroState}
        onRetry={() => { void home.refetch(); void movies.refetch() }}>
        {featured.length > 0 && <HeroCarousel movies={featured} />}
      </StateView>

      <div className="container">
        <section className="section" aria-labelledby="cartelera">
          <div className="section-head">
            <div className={styles.heading}>
              <h2 id="cartelera">En cartelera</h2>
              {where
                ? <p className={styles.where}><MapPin size={15} aria-hidden="true" /> {where}</p>
                : <p className={styles.where}>En todos nuestros cines. <button type="button" className={styles.link} onClick={() => askForComplexes()}>Elige tu cine</button> para ver solo lo que tienes cerca.</p>}
            </div>
            <Link to={`/cartelera${dateQuery}`} className="btn btn-small btn-secondary">Ver todos los horarios <ArrowRight size={16} /></Link>
          </div>
          <div className={`card ${styles.dateCard}`}>
            <DateStrip value={date} onChange={setDate} days={days} today={today} available={available.data} />
            <FilterButton screenings={screenings.data ?? []} timeZone={timeZone} state={filterState} />
          </div>
          <StateView loading={screenings.isPending || movies.isPending} error={screenings.error} empty={!showing.length} skeleton="cards"
            emptyTitle={activeCount ? 'Ninguna función cumple estos filtros' : `No hay funciones el ${formatDate(date)}`}
            emptyText={activeCount ? 'Desmarca algún filtro o prueba con otra fecha.' : where ? 'Prueba con otra fecha u otros cines.' : 'Prueba con otra fecha.'}
            onRetry={() => void screenings.refetch()}>
            <ul className={cx(styles.posterGrid, screenings.isPlaceholderData && styles.refreshing)} role="list">
              {showing.map(item => (
                <li key={item.movie.id}>
                  <Link to={`/peliculas/${item.movie.slug}${dateQuery}`} className={styles.posterCard}>
                    <PosterArt title={item.movie.title} accent={item.movie.accent} rating={item.movie.rating.code} src={item.movie.posterUrl} decorative />
                    <span className={styles.posterTitle}>{item.movie.title}</span>
                    <span className={styles.posterMeta}>{item.movie.isSpecialEvent ? 'Evento especial' : STAGE_LABELS[item.movie.stage]} · {item.movie.genres[0]}</span>
                    {/* Sin cines elegidos el número sumaría todos los complejos: solo se muestran los formatos. */}
                    {(selectedComplexIds.length > 0 || item.formats.size > 0) && (
                      <span className={styles.posterExtra}>
                        {selectedComplexIds.length > 0 && <span className={styles.count}>{item.count} {item.count === 1 ? 'función' : 'funciones'}</span>}
                        {[...item.formats].sort(byProjectionLast).map(format => <span key={format} className={styles.format}>{format}</span>)}
                      </span>
                    )}
                  </Link>
                  <SynopsisButton slug={item.movie.slug} title={item.movie.title} />
                </li>
              ))}
            </ul>
          </StateView>
          <UpcomingMovies movies={movies.data ?? []} complexIds={browseComplexIds} date={date} shownIds={new Set((screenings.data ?? []).map(item => item.movieId))} />
        </section>

        {upcoming.length > 0 && (
          <section className="section" aria-labelledby="proximamente">
            <div className="section-head">
              <h2 id="proximamente">Próximamente y eventos</h2>
              <Link to="/proximamente" className="btn btn-small btn-secondary">Ver todo <ArrowRight size={16} /></Link>
            </div>
            <ul className={styles.posters} role="list">
              {upcoming.map(movie => (
                <li key={movie.id}>
                  <Link to={`/peliculas/${movie.slug}`} className={styles.posterCard}>
                    <PosterArt title={movie.title} accent={movie.accent} rating={movie.rating.code} src={movie.posterUrl} decorative />
                    <span className={styles.posterTitle}>{movie.title}</span>
                    <span className={styles.posterMeta}>{movie.isSpecialEvent ? 'Evento · ' : movie.stage === 'presale' ? 'Preventa · ' : 'Estreno · '}{formatDate(movie.releaseDate, 'short')}</span>
                  </Link>
                  <SynopsisButton slug={movie.slug} title={movie.title} />
                </li>
              ))}
            </ul>
          </section>
        )}

        {highlights.length > 0 && (
          <section className={`section ${styles.highlights}`} aria-label="Destacados del sitio">
            {highlights.map(item => (
              <article key={item.id} className={cx(styles.highlight, styles[item.tone])}>
                <h2>{item.title}</h2>
                <p>{item.text}</p>
                <Link to={item.ctaPath} className="btn btn-small btn-dark">{item.ctaLabel}</Link>
              </article>
            ))}
          </section>
        )}

        <section className={`section ${styles.last}`} aria-labelledby="experiencias">
          <div className="section-head"><h2 id="experiencias"><Sparkles size={22} aria-hidden="true" className={styles.inlineIcon} /> Experiencias</h2></div>
          <ul className={styles.experiences} role="list">
            {EXPERIENCES.map(item => (
              <li key={item.code}>
                <button type="button" className={styles.experience} aria-haspopup="dialog" onClick={() => openExperience(item)}>
                  <strong>{item.name}</strong>
                  <span>{item.text}</span>
                  <span className={styles.experienceCta}>Ver cines con {item.name} <ArrowRight size={15} aria-hidden="true" /></span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  )
}
