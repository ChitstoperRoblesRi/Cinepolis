/**
 * Vencimiento por inactividad, en todo el sitio, como en cinepolis.com:
 * - Cuenta el tiempo sin ninguna interacción (mouse, teclado, toque, rueda o desplazamiento). No se ve en pantalla.
 * - Tras `IDLE_MS` sin actividad aparece una ventana al centro con la cuenta regresiva de `COUNTDOWN_MS` hasta que
 *   se cierre la sesión (en total, unos 10 minutos). Es modal: no se cierra con Esc ni con clic fuera; solo
 *   «Continuar» la reinicia. Vuelve a salir si el cliente se vuelve a quedar inactivo.
 * - Al llegar a cero se liberan los asientos, se vacía el carrito, se cierra la sesión del Club (si había) y se avisa
 *   que la sesión terminó, con un botón a la página principal.
 * Mientras haya boletos, el apartado se renueva cada minuto en el servidor (también durante la cuenta regresiva).
 *
 * Para que no falle (antes a veces no salía y a veces salía con el cliente activo):
 * - El tiempo se mide con el reloj, no con los ticks: en otra pestaña el navegador frena los temporizadores. Al volver,
 *   si ya pasó el tiempo, primero se muestra el aviso o, si llegó a cero, la sesión termina.
 * - La última actividad se comparte entre pestañas (`localStorage`): usar el sitio en otra pestaña cuenta.
 * - Lo que ocurre dentro de un reproductor incrustado (tráileres de YouTube) no llega a la página: mientras el foco
 *   está en él, o hay un video con sonido reproduciéndose, cuenta como actividad.
 */
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { Clock } from 'lucide-react'
import BaseDialog from '@/shared/ui/BaseDialog'
import { useServices } from '@/app/services'
import { appStore } from '@/app/stores/app'
import { cartStore, useCartStore } from '@/app/stores/cart'
import { activeOrderStore, currentOrder, useActiveOrder, verifyActiveOrder } from '@/features/checkout/activeOrder'
import { cancelOrder } from '@/features/checkout/orderGuard'
import { toApiError } from '@/shared/lib/errors'
import styles from './InactivityGuard.module.css'

export const IDLE_MS = 8 * 60_000
export const COUNTDOWN_MS = 2 * 60_000
const RENEW_MS = 60_000
const TICK_MS = 1000
const ACTIVITY = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'scroll', 'touchstart', 'input'] as const
/** Última actividad en cualquier pestaña del sitio (clave nueva; ninguna anterior cambia de nombre). */
export const LAST_ACTIVITY_KEY = 'cp-last-activity'

type Phase = 'active' | 'warning' | 'expired'

const clock = (ms: number) => {
  const total = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

function sharedActivity(): number {
  try {
    return Number(localStorage.getItem(LAST_ACTIVITY_KEY)) || 0
  } catch {
    return 0
  }
}

function shareActivity(time: number) {
  try {
    localStorage.setItem(LAST_ACTIVITY_KEY, String(time))
  } catch {
    // Sin almacenamiento (modo privado estricto) cada pestaña cuenta por su cuenta.
  }
}

/** El cliente está usando algo que no avisa a la página: un reproductor incrustado o un video con sonido. */
function busyElsewhere(): boolean {
  if (document.visibilityState !== 'visible') return false
  if (document.activeElement instanceof HTMLIFrameElement) return true
  return [...document.querySelectorAll('video')].some(video => !video.paused && !video.muted && !video.ended)
}

export default function InactivityGuard() {
  const { checkout, account } = useServices()
  const navigate = useNavigate()
  const order = useActiveOrder()
  const hasFood = useCartStore(state => state.lines.length > 0)
  const holding = Boolean(order)
  const [phase, setPhase] = useState<Phase>('active')
  const [now, setNow] = useState(() => Date.now())
  const lastActivity = useRef(Date.now())
  const phaseRef = useRef(phase)
  useEffect(() => { phaseRef.current = phase }, [phase])

  // Cualquier interacción cuenta como actividad, salvo con la ventana de aviso abierta: ahí solo el botón la reinicia.
  // Si ya pasó el tiempo de inactividad (por ejemplo, al volver de otra pestaña), interactuar no reinicia la cuenta:
  // primero se muestra el aviso o, si ya llegó a cero, la sesión termina.
  useEffect(() => {
    let last = 0
    const mark = () => {
      const time = Date.now()
      if (time - last < TICK_MS || phaseRef.current !== 'active') return
      last = time
      lastActivity.current = Math.max(lastActivity.current, sharedActivity())
      if (time - lastActivity.current >= IDLE_MS) {
        setNow(time)
        return
      }
      lastActivity.current = time
      shareActivity(time)
    }
    const onVisible = () => { if (document.visibilityState === 'visible') setNow(Date.now()) }
    // Otra pestaña registró actividad: cuenta aquí también.
    const onStorage = (event: StorageEvent) => {
      if (event.key !== LAST_ACTIVITY_KEY || phaseRef.current !== 'active') return
      lastActivity.current = Math.max(lastActivity.current, Number(event.newValue) || 0)
    }
    ACTIVITY.forEach(type => window.addEventListener(type, mark, { passive: true, capture: true }))
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    window.addEventListener('storage', onStorage)
    shareActivity(lastActivity.current)
    return () => {
      ACTIVITY.forEach(type => window.removeEventListener(type, mark, { capture: true }))
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  // Reloj de la cuenta: cada segundo, en todo el sitio.
  useEffect(() => {
    const timer = window.setInterval(() => {
      const time = Date.now()
      if (phaseRef.current === 'active' && time - lastActivity.current < IDLE_MS && busyElsewhere()) {
        lastActivity.current = time
        shareActivity(time)
      }
      setNow(time)
    }, TICK_MS)
    return () => window.clearInterval(timer)
  }, [])

  // Renueva el apartado de asientos mientras no haya terminado la sesión.
  useEffect(() => {
    if (!holding || phase === 'expired') return
    const renew = async () => {
      const current = currentOrder()
      if (!current) return
      try {
        const hold = await checkout.renewHold(current.holdId)
        const latest = currentOrder()
        if (latest?.holdId === hold.id) activeOrderStore.getState().set({ ...latest, expiresAt: hold.expiresAt.toISOString() })
      } catch (error) {
        // Si el servidor ya no tiene el apartado (por ejemplo, tras perder la conexión), la compra sale del carrito.
        if (toApiError(error).code === 'HOLD_EXPIRED') await verifyActiveOrder(checkout)
      }
    }
    const timer = window.setInterval(() => void renew(), RENEW_MS)
    return () => window.clearInterval(timer)
  }, [holding, phase, checkout])

  const idleFor = now - lastActivity.current
  const remaining = IDLE_MS + COUNTDOWN_MS - idleFor

  // Fases: aviso tras la inactividad y fin de la sesión al llegar a cero.
  useEffect(() => {
    if (phase === 'active' && idleFor >= IDLE_MS) {
      // Otra pestaña pudo seguir activa: se revisa antes de avisar.
      const shared = sharedActivity()
      if (shared > lastActivity.current) {
        lastActivity.current = shared
        return
      }
      setPhase(remaining <= 0 ? 'expired' : 'warning')
    }
    if (phase === 'warning' && remaining <= 0) setPhase('expired')
  }, [phase, idleFor, remaining])

  // Al terminar la sesión se cancela la compra y se cierra la sesión del Club.
  useEffect(() => {
    if (phase !== 'expired') return
    const current = currentOrder()
    if (current) void cancelOrder(checkout, current)
    else cartStore.getState().clear()
    if (appStore.getState().session.kind === 'customer') {
      void account.signOut().then(session => appStore.getState().setSession(session)).catch(() => undefined)
    }
  }, [phase, checkout, account])

  function keepGoing() {
    lastActivity.current = Date.now()
    shareActivity(lastActivity.current)
    setNow(lastActivity.current)
    setPhase('active')
  }

  function goHome() {
    keepGoing()
    void navigate('/')
  }

  const buying = holding || hasFood
  return (
    <>
      <BaseDialog open={phase === 'warning'} label="¿Sigues ahí?" size="small" hideClose closeOnBackdrop={false}
        // Esc no la cierra: solo «Continuar».
        onClose={() => undefined}
        footer={phase === 'warning' && <button type="button" className="btn btn-primary btn-block" data-autofocus onClick={keepGoing}>Continuar</button>}>
        {phase === 'warning' && (
          <div className={styles.warning}>
            <Clock size={34} aria-hidden="true" className={styles.icon} />
            <strong>¿Sigues ahí?</strong>
            <p>Por inactividad, tu sesión se cerrará en</p>
            <p className={styles.time} role="timer">{clock(remaining)}</p>
            {buying && <p className="muted">Liberaremos tus asientos y vaciaremos tu carrito.</p>}
          </div>
        )}
      </BaseDialog>
      <BaseDialog open={phase === 'expired'} label="Tu sesión terminó" size="small" hideClose closeOnBackdrop={false} onClose={goHome}
        header={<h2>Tu sesión terminó</h2>}
        footer={<button type="button" className="btn btn-primary btn-block" onClick={goHome}>Ir a la página principal</button>}>
        <p>Pasó demasiado tiempo sin actividad, así que cerramos tu sesión. Si tenías una compra en curso, liberamos tus asientos y vaciamos el carrito.</p>
      </BaseDialog>
    </>
  )
}
