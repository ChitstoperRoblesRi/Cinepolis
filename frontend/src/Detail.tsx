import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { useMovie, useScreeningDates, useScreenings } from './app/queries'
import { formatTime } from './shared/lib/datetime'
import StateView from './shared/ui/StateView'
import type { Complex } from './domain/models'

export default function Detail({ cine }: { cine: Complex }) {
  const slug = useParams().slug!
  const movie = useMovie(slug)
  const dates = useScreeningDates(movie.data?.id, [cine.id])
  const [day, select] = useState('')
  const date = dates.data?.includes(day) ? day : dates.data?.[0] ?? ''
  const screenings = useScreenings([cine.id], date, movie.data?.id)
  const m = movie.data
  return <section className="page-wrap subview-pad"><Link className="back-link" to="/">← Volver a cartelera</Link>
    <StateView loading={movie.isPending} error={movie.error} onRetry={() => void movie.refetch()}>
      {m && <div className="detail-layout">{m.posterUrl && <img className="detail-poster" src={m.posterUrl} alt=""/>}
        <div><h1 className="detail-title">{m.title}</h1><p>{m.rating.code} · {m.durationMinutes} min · {m.genres.join(', ')}</p>
          <p className="detail-synopsis">{m.synopsis}</p>
          <p><strong>Dirección</strong> · {m.cast.filter(c => c.role === 'director').map(c => c.name).join(', ') || 'Sin información'}</p>
          <p><strong>Reparto</strong> · {m.cast.filter(c => c.role !== 'director').map(c => c.name).join(', ') || 'Sin información'}</p>
          <div className="date-tabs">{dates.data?.map(d => <button key={d} className={'date-tab ' + (date === d ? 'active' : '')} onClick={() => select(d)}>{d}</button>)}</div>
          <StateView loading={dates.isPending || (!!date && screenings.isPending)} error={dates.error ?? screenings.error} empty={!date || !screenings.data?.length} emptyTitle="Sin horarios disponibles">
            <div className="showtime-grid">{screenings.data?.filter(s => s.businessDate === date && s.status === 'on-sale').map(s =>
              <Link className="showtime-pill" key={s.id} to={'/compra/' + s.id}><strong>{formatTime(s.startsAt,cine.timeZone)}</strong> {s.room.label} · {s.projection.name} · {s.language.name}</Link>)}</div>
          </StateView>
        </div></div>}
    </StateView></section>
}
