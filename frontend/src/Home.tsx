import { useRef, useState } from 'react'
import { Link } from 'react-router'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useMovies } from '@/app/queries'
import { useAppStore } from '@/app/stores/app'
import type { Movie } from '@/domain/models'
import { STAGE_LABELS } from '@/domain/labels'
import StateView from '@/shared/ui/StateView'




import { useQuery } from '@tanstack/react-query'
import { useServices } from './app/services'
function useFormatMovies(ids: string[], tab: string) {
  const { catalog } = useServices()
  const enabled = tab === 'imax' || tab === 'vip'
  const query = useQuery({queryKey:['format-screenings',ids], enabled, queryFn: ({signal}) =>
    catalog.listScreenings({complexIds:ids, date:''},signal)})
  return enabled ? new Set(query.data?.filter(s => [s.room.type.code,s.projection.code].includes(tab) ||
    (tab === 'vip' && s.room.type.name.toLowerCase().includes('vip'))).map(s=>s.movieId)) : null
}
function MovieRail({ title, movies }: { title: string; movies: Movie[] }) {
  const rail = useRef<HTMLDivElement>(null)
  if (!movies.length) return null
  function scroll(direction: number) {
    const el = rail.current
    el?.scrollBy({ left: el.clientWidth * direction, behavior: 'smooth' })
  }
  return <section className="rail-section" aria-label={title}>
    <h2 className="rail-heading">{title}</h2>
    <div className="carousel-shell">
      <button className="carousel-arrow prev" aria-label={'Anterior en ' + title} onClick={() => scroll(-1)}><ChevronLeft/></button>
      <div className="poster-rail" ref={rail}>{movies.map(movie =>
        <Link className="poster-card" key={movie.id} to={'/peliculas/' + movie.slug} aria-label={movie.title}>
          {movie.posterUrl && <img src={movie.posterUrl} alt="" loading="lazy"/>}
          <div className="poster-hover-bar"><strong>{movie.title}</strong><p>{movie.rating.code} · {movie.durationMinutes} min</p></div>
        </Link>)}</div>
      <button className="carousel-arrow next" aria-label={'Siguiente en ' + title} onClick={() => scroll(1)}><ChevronRight/></button>
    </div>
  </section>
}

function Featured({ movies }: { movies: Movie[] }) {
  const [index, setIndex] = useState(0)
  const movie = movies[index % movies.length]
  if (!movie) return null
  return <section className="hero-wrapper" aria-label="Películas destacadas"><div className="hero-stage">
    {movie.trailerUrl && /\.(mp4|webm)(\?|$)/i.test(movie.trailerUrl) && !matchMedia('(prefers-reduced-motion: reduce)').matches
      ? <video className="hero-video" key={movie.id} src={movie.trailerUrl} poster={movie.backdropUrl ?? undefined} autoPlay muted loop playsInline/>
      : movie.backdropUrl && <img className="hero-video" src={movie.backdropUrl} alt=""/>}
    <div className="hero-overlay"/>
    <div className="hero-inner">{movie.posterUrl && <img className="hero-poster" src={movie.posterUrl} alt=""/>}
      <div className="hero-copy"><span className="hero-kicker">{STAGE_LABELS[movie.stage]}</span>
        <h1 className="hero-title">{movie.title}</h1>
        <div className="hero-actions"><Link className="hero-btn-primary" to={'/peliculas/' + movie.slug}>Comprar boletos</Link>
          {movie.trailerUrl && /^https?:\/\//i.test(movie.trailerUrl) && <a className="hero-btn-ghost" href={movie.trailerUrl} target="_blank" rel="noreferrer">Ver tráiler</a>}
        </div></div></div>
    {movies.length > 1 && <><button className="hero-arrow prev" aria-label="Película anterior" onClick={() => setIndex(i => (i + movies.length - 1) % movies.length)}><ChevronLeft/></button>
      <button className="hero-arrow next" aria-label="Película siguiente" onClick={() => setIndex(i => (i + 1) % movies.length)}><ChevronRight/></button></>}
  </div></section>
}

export default function HomeView({ term, tab }: { term: string; tab: string }) {
  const ids = useAppStore(s => s.selectedComplexIds)
  const query = useMovies(ids)
  const films = query.data ?? []
  const filtered = useFormatMovies(ids, tab)
  const movies = films.filter(m => m.title.toLocaleLowerCase().includes(term.toLocaleLowerCase()) &&
    (tab !== 'preventas' || m.stage === 'presale') && (!filtered || filtered.has(m.id)))
  return <div className="prototype-home">
    <StateView loading={query.isPending} error={query.error} empty={!movies.length} emptyTitle="Sin películas disponibles" onRetry={() => void query.refetch()}>
      <Featured movies={movies.slice(0, 6)}/>
      <div className="page-wrap"><MovieRail title="Estrenos" movies={movies.filter(m => m.stage === 'premiere')}/>
        <MovieRail title="Todas las películas" movies={movies}/></div>
    </StateView>
  </div>
}
