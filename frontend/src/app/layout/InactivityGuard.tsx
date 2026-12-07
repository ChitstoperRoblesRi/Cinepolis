/**
 * Vencimiento por inactividad. Mientras haya algo en el carrito (boletos o alimentos):
 * - Con el cliente activo, el apartado de asientos se renueva cada minuto en el servidor, así que no vence.
 * - Tras `IDLE_MS` sin actividad aparece una ventana al centro con la cuenta regresiva de `COUNTDOWN_MS`. Es modal:
 *   el resto de la página queda inerte y no se cierra con Esc ni con clic fuera; solo «Continuar compra» la reinicia.
 *   La ventana vuelve a salir si el cliente se vuelve a quedar inactivo.
 * - Si llega a cero se libera todo el carrito y se avisa que la sesión expiró, con un botón al inicio.
 * El apartado se sigue renovando durante la cuenta regresiva: los asientos se conservan hasta que llega a cero.
 */
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { Clock } from 'lucide-react'
import BaseDialog from '@/shared/ui/BaseDialog'
import { useServices } from '@/app/services'
import { cartStore, useCartStore } from '@/app/stores/cart'
import { activeOrderStore, currentOrder, useActiveOrder, verifyActiveOrder } from '@/features/checkout/activeOrder'
import { cancelOrder } from '@/features/checkout/orderGuard'
import { toApiError } from '@/shared/lib/errors'
import styles from './InactivityGuard.module.css'

export const IDLE_MS = 5 * 60_000
export const COUNTDOWN_MS = 10 * 60_000
const RENEW_MS = 60_000
const ACTIVITY = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'scroll', 'touchstart'] as const

type Phase = 'active' | 'warning' | 'expired'

const clock = (ms: number) => {
  const total = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

export default function InactivityGuard() {
  const { checkout } = useServices()
  const navigate = useNavigate()
  const order = useActiveOrder()
  const hasFood = useCartStore(state => state.lines.length > 0)
  const watching = Boolean(order) || hasFood
  const [phase, setPhase] = useState<Phase>('active')
  const [now, setNow] = useState(() => Date.now())
  const lastActivity = useRef(Date.now())
  const phaseRef = useRef(phase)
  useEffect(() => { phaseRef.current = phase }, [phase])

  // Cualquier interacción cuenta como actividad, salvo con la ventana de aviso abierta: ahí solo el botón la reinicia.
  // El tiempo se mide con el reloj, no con los ticks: en otra pestaña el navegador frena o detiene los temporizadores.
  // Por eso, si ya pasó el tiempo de inactividad (por ejemplo, al volver de otra pestaña), mover el mouse no reinicia
  // la cuenta: primero se muestra el aviso o, si ya llegó a cero, la sesión expira.
  useEffect(() => {
    let last = 0
    const mark = () => {
      const time = Date.now()
      if (time - last < 1000 || phaseRef.current !== 'active') return
      last = time
      if (time - lastActivity.current >= IDLE_MS) {
        setNow(time)
        return
      }
      lastActivity.current = time
    }
    const onVisible = () => { if (document.visibilityState === 'visible') setNow(Date.now()) }
    ACTIVITY.forEach(type => window.addEventListener(type, mark, { passive: true, capture: true }))
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    return () => {
      ACTIVITY.forEach(type => window.removeEventListener(type, mark, { capture: true }))
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
    }
  }, [])

  // Al llenarse el carrito empieza la cuenta desde cero; vacío, no hay nada que vigilar.
  useEffect(() => {
    if (!watching) return
    lastActivity.current = Date.now()
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [watching])

  // Renueva el apartado de asientos mientras no haya vencido la sesión.
  useEffect(() => {
    if (!watching || phase === 'expired') return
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
  }, [watching, phase, checkout])

  const idleFor = now - lastActivity.current
  const remaining = IDLE_MS + COUNTDOWN_MS - idleFor

  // Fases: aviso tras la inactividad y vencimiento al llegar a cero.
  useEffect(() => {
    if (!watching) {
      if (phase === 'warning') setPhase('active')
      return
    }
    if (phase === 'active' && idleFor >= IDLE_MS) setPhase('warning')
    if (phase === 'warning' && remaining <= 0) {
      setPhase('expired')
      const current = currentOrder()
      if (current) void cancelOrder(checkout, current)
      else cartStore.getState().clear()
    }
  }, [watching, phase, idleFor, remaining, checkout])

  function keepGoing() {
    lastActivity.current = Date.now()
    setPhase('active')
  }

  function goHome() {
    setPhase('active')
    void navigate('/')
  }

  return (
    <>
      <BaseDialog open={phase === 'warning' && watching} label="¿Sigues ahí?" size="small" hideClose closeOnBackdrop={false}
        // Esc no la cierra: solo «Continuar compra».
        onClose={() => undefined}
        footer={phase === 'warning' && watching && <button type="button" className="btn btn-primary btn-block" data-autofocus onClick={keepGoing}>Continuar compra</button>}>
        {phase === 'warning' && watching && (
          <div className={styles.warning}>
            <Clock size={34} aria-hidden="true" className={styles.icon} />
            <strong>¿Sigues ahí?</strong>
            <p>Por inactividad, tu compra se cancelará en</p>
            <p className={styles.time} role="timer">{clock(remaining)}</p>
            <p className="muted">Liberaremos tus asientos y vaciaremos tu carrito.</p>
          </div>
        )}
      </BaseDialog>
      <BaseDialog open={phase === 'expired'} label="Tu sesión expiró" size="small" hideClose closeOnBackdrop={false} onClose={goHome}
        header={<h2>Tu sesión expiró</h2>}
        footer={<button type="button" className="btn btn-primary btn-block" onClick={goHome}>Ir a la página principal</button>}>
        <p>Pasó demasiado tiempo sin actividad, así que cancelamos tu compra: liberamos tus asientos y vaciamos el carrito.</p>
      </BaseDialog>
    </>
  )
}
