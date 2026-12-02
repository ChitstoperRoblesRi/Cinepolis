import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useServices } from './app/services'
import { useSeatMap } from './features/seats/useSeatMap'
import SeatMap from './features/seats/SeatMap'
import StateView from './shared/ui/StateView'
import type { Hold, Screening } from './domain/models'

interface Props {
  screening: Screening
  hold: Hold | null
  initialTypes: Record<string,string>
  onHold: (hold: Hold, types: Record<string,string>) => void
  max: number
}
export default function Seats({ screening, hold, initialTypes, onHold, max }: Props) {
  const { checkout } = useServices()
  const map = useSeatMap(screening.id, screening.layout)
  const [selected, setSelected] = useState(hold?.seatIds ?? [])
  const [types,setTypes]=useState(initialTypes)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const fares = useQuery({queryKey:['fares',screening.id],queryFn:()=>checkout.getTicketPrices(screening.id)})
  useEffect(() => {
    if (!map.snapshot || busy) return
    const statuses = map.snapshot.seats
    setSelected(ids => ids.filter(id => hold?.seatIds.includes(id) || statuses[id] === 'available'))
  }, [map.snapshot, hold, busy])
  async function reserve() {
    setBusy(true)
    try {
      const next = hold ? await checkout.updateHold(hold.id,selected) : await checkout.createHold(screening.id,selected,crypto.randomUUID())
      onHold(next,types)
    } catch { setError('No se pudo apartar la selección. Revisa la disponibilidad.'); await map.refresh() }
    finally { setBusy(false) }
  }
  return <div className="booking-grid"><div className="seat-stage"><StateView loading={!map.snapshot || map.layout.isPending} error={map.layout.error}>
    {map.snapshot && map.layout.data && <SeatMap layout={map.layout.data} statuses={map.snapshot.seats} selected={new Set(selected)} limitReached={selected.length >= max}
      onToggle={seat => { if (!busy) setSelected(ids => ids.includes(seat.id) ? ids.filter(id => id !== seat.id) : ids.length < max ? [...ids,seat.id] : ids) }}/>}
    </StateView></div><aside className="summary-card"><h2>Tu pedido</h2><p>{screening.room.label} · {selected.length} de {max} asientos</p>
      <p>{map.layout.data?.rows.flatMap(r=>r.cells).filter(c=>c && selected.includes(c.id)).map(c=>c!.label).join(', ')}</p>
      {selected.map(id=><label className="field" key={id}>{map.layout.data?.rows.flatMap(r=>r.cells).find(c=>c?.id===id)?.label}
        <select value={types[id] ?? 'tt-general'} onChange={e=>setTypes({...types,[id]:e.target.value})}>
          {fares.data?.filter(f=>f.allowed).map(f=><option key={f.ticketTypeId} value={f.ticketTypeId}>{f.name}</option>)}
        </select></label>)}
      {error && <p role="alert">{error}</p>}<button className="btn-primary" disabled={busy || !selected.length || map.channel !== 'connected'} onClick={reserve}>Continuar a dulcería</button></aside></div>
}
