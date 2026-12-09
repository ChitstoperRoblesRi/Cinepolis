import { useEffect, useLayoutEffect, useRef } from 'react'
import { Outlet, ScrollRestoration, useBlocker, useLocation, useMatches, useNavigation } from 'react-router'
import AppHeader from '@/app/layout/AppHeader'
import AccountDialog from '@/features/account/AccountDialog'
import AppFooter from '@/app/layout/AppFooter'
import FeedbackHost from '@/app/layout/FeedbackHost'
import ComplexPicker from '@/app/layout/ComplexPicker'
import SynopsisDialog from '@/features/billboard/SynopsisDialog'
import InactivityGuard from '@/app/layout/InactivityGuard'
import CineLoader from '@/shared/ui/CineLoader'
import { useConfig, useServices } from '@/app/services'
import { appStore } from '@/app/stores/app'
import { useComplexFormats } from '@/app/queries'
import { blockReason, confirmLeave, type BlockReason } from '@/app/navigation'
import { checkoutTarget, confirmOpenScreening } from '@/features/checkout/orderGuard'
import type { RouteHandle } from '@/app/router'
import styles from './App.module.css'

/** Esqueleto: encabezado, contenido, pie y ventanas globales. */
export default function App() {
  const config = useConfig()
  const services = useServices()
  const location = useLocation()
  const matches = useMatches()
  // Cada vista se descarga al visitarla; mientras llega otra página se muestra el logo.
  const navigation = useNavigation()
  const changingPage = navigation.state === 'loading' && navigation.location.pathname !== location.pathname
  const handle = (matches.at(-1)?.handle ?? {}) as RouteHandle
  const focused = handle.focused === true

  // La sinopsis abierta se cierra al cambiar de página.
  useEffect(() => { appStore.getState().showSynopsis(null) }, [location.pathname])

  // Los formatos de cada cine (buscador, selector y experiencias) se deducen de la cartelera.
  const complexFormats = useComplexFormats()
  useEffect(() => {
    if (complexFormats.data) appStore.getState().setComplexFormats(complexFormats.data)
  }, [complexFormats.data])

  // Efecto de diseño: corre antes que los de las vistas, que pueden poner un título más específico (la película).
  useLayoutEffect(() => {
    document.title = `${handle.title ?? 'Cinépolis'} · Cinépolis`
  }, [handle.title, location.pathname])

  // El único bloqueo de navegación de la aplicación (ver `app/navigation.ts`).
  const reason = useRef<BlockReason>(null)
  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    reason.current = blockReason(currentLocation, nextLocation)
    return reason.current !== null
  })
  useEffect(() => {
    if (blocker.state !== 'blocked') return
    if (reason.current === 'needs-complex') {
      appStore.getState().askForComplexes(blocker.location.pathname + blocker.location.search)
      blocker.reset()
      return
    }
    let active = true
    // Si el usuario conserva sus boletos, se queda en la página donde estaba.
    const decide = reason.current === 'replace-order'
      ? confirmOpenScreening(checkoutTarget(blocker.location.pathname) ?? '', services)
      : confirmLeave()
    void decide.then(ok => {
      if (!active) return
      if (ok) blocker.proceed()
      else blocker.reset()
    })
    return () => { active = false }
  }, [blocker, services])

  return (
    <>
      <a className="skip-link" href="#contenido">Saltar al contenido</a>
      {config.apiMode === 'mock' && (
        <div className={styles.demoBar} role="note">Ambiente de demostración: datos simulados, sin cobros reales.</div>
      )}
      {!focused && <AppHeader />}
      <main id="contenido" tabIndex={-1} className={styles.main}>
        {/* La clave por ruta vuelve a montar la vista al cambiar de página, con una transición breve. */}
        <div key={location.pathname} className={styles.page}><Outlet /></div>
      </main>
      {!focused && <AppFooter />}
      {changingPage && <CineLoader variant="overlay" />}
      <ComplexPicker />
      <SynopsisDialog />
      {/* También en la compra (sin encabezado): ahí se inicia sesión para ver los beneficios del Club. */}
      <AccountDialog />
      <InactivityGuard />
      <FeedbackHost />
      <ScrollRestoration />
    </>
  )
}
