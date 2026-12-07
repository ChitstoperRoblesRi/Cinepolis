/**
 * Menú del socio al tocar el botón de usuario con sesión: nombre, puntos, nivel, barra de visitas y las secciones de
 * Mi cuenta en una fila con desplazamiento lateral. Cada opción abre su página.
 */
import { useEffect, useLayoutEffect, useRef } from 'react'
import { Link } from 'react-router'
import { ChevronRight, LogOut } from 'lucide-react'
import { useClubMembership } from '@/app/queries'
import { useAppStore } from '@/app/stores/app'
import { formatPoints } from '@/shared/lib/money'
import { cx } from '@/shared/lib/cx'
import { ACCOUNT_SECTIONS, sectionPath } from './accountSections'
import { initials, levelTone, visitProgress } from './clubLevels'
import { useSignOut } from './useSignOut'
import styles from './MemberMenu.module.css'

export default function MemberMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const membership = useClubMembership()
  const name = useAppStore(state => state.session.displayName)
  const member = membership.data
  const panel = useRef<HTMLDivElement>(null)
  const signOut = useSignOut()

  // En celular el menú es fijo: empieza justo debajo del botón, esté donde esté el encabezado.
  useLayoutEffect(() => {
    const trigger = document.querySelector('[data-member-trigger]')
    if (open && trigger) panel.current?.style.setProperty('--menu-top', `${trigger.getBoundingClientRect().bottom + 10}px`)
  }, [open])

  // Esc o un clic fuera lo cierran; al abrir, el foco va a la primera opción.
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node
      if (!panel.current?.contains(target) && !(target as HTMLElement).closest?.('[data-member-trigger]')) onClose()
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPointer)
    panel.current?.querySelector<HTMLElement>('a')?.focus()
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPointer)
    }
  }, [open, onClose])

  if (!open) return null
  const progress = member ? visitProgress(member) : null

  return (
    <div ref={panel} className={styles.menu} role="dialog" aria-label="Tu cuenta Club">
      <div className={cx(styles.head, member && styles[levelTone(member.levelName)])}>
        <span className={styles.avatar} aria-hidden="true">{member ? initials(member.firstName, member.lastName) : initials(name ?? '', '')}</span>
        <div className={styles.who}>
          <strong>{member ? `${member.firstName} ${member.lastName}` : name ?? 'Socio Club'}</strong>
          {member
            ? <span>{formatPoints(member.pointsBalanceCents)} puntos · {member.levelName}</span>
            : <span>{membership.isPending ? 'Cargando tu Club…' : 'No pudimos cargar tu Club.'}</span>}
        </div>
      </div>
      {member && progress && (
        <div className={styles.progress}>
          <div className={styles.bar} role="progressbar" aria-valuemin={0} aria-valuemax={progress.goal} aria-valuenow={progress.value}
            aria-label={`Visitas del semestre: ${member.visits} de ${progress.goal}`}>
            <span style={{ width: `${(progress.value / progress.goal) * 100}%` }} />
          </div>
          <small>{member.visits} {member.visits === 1 ? 'visita' : 'visitas'} este semestre. {progress.text}</small>
        </div>
      )}
      <nav className={styles.options} aria-label="Mi cuenta">
        {ACCOUNT_SECTIONS.map(section => (
          <Link key={section.id} to={sectionPath(section.id)} className={styles.option} onClick={onClose}>
            <section.icon size={22} aria-hidden="true" />
            <span>{section.label}</span>
          </Link>
        ))}
      </nav>
      <div className={styles.foot}>
        <Link to="/mi-cuenta" className={styles.all} onClick={onClose}>Ir a mi cuenta <ChevronRight size={16} aria-hidden="true" /></Link>
        <button type="button" className={styles.out} onClick={() => { onClose(); void signOut() }}><LogOut size={16} aria-hidden="true" /> Cerrar sesión</button>
      </div>
    </div>
  )
}
