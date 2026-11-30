/** Horarios de la misma película, cine y día arriba del mapa: cambiar de función sin salir de la compra. */
import type { Screening } from '@/domain/models'
import { formatTime } from '@/shared/lib/datetime'
import { cx } from '@/shared/lib/cx'
import styles from './ShowtimeTabs.module.css'

interface Props {
  screenings: Screening[]
  currentId: string
  timeZone: string | undefined
  onPick: (screening: Screening) => void
}

export default function ShowtimeTabs({ screenings, currentId, timeZone, onPick }: Props) {
  const sorted = [...screenings].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
  return (
    <div className={styles.tabs} role="group" aria-label="Otros horarios de esta película">
      {sorted.map(item => {
        const current = item.id === currentId
        const off = !current && item.status !== 'on-sale'
        return (
          <button key={item.id} type="button" className={cx(styles.tab, current && styles.current)} aria-pressed={current} disabled={off}
            title={`${item.room.type.name} · ${item.projection.name} · ${item.language.name}`}
            onClick={() => { if (!current) onPick(item) }}>
            <strong>{formatTime(item.startsAt, timeZone)}</strong>
            <small>{item.room.type.name} · {item.projection.name} · {item.language.name}</small>
          </button>
        )
      })}
    </div>
  )
}
