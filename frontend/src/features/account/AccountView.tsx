/**
 * Mi cuenta (`/mi-cuenta` y `/mi-cuenta/:seccion`).
 * - Sin sesión: el acceso al Club (iniciar sesión, crear cuenta o vincular tarjeta) y las compras hechas desde este navegador.
 * - Con sesión: la página del socio. Encabezado con sus iniciales, «Bienvenido, <nombre>», puntos y nivel; a la izquierda,
 *   el menú vertical con las secciones (información personal, Club, compras, favoritos, métodos de pago y ajustes) y
 *   cerrar sesión.
 */
import { useEffect, useRef, type JSX } from 'react'
import { Link, NavLink, Navigate, useParams } from 'react-router'
import { LogOut } from 'lucide-react'
import StateView from '@/shared/ui/StateView'
import { useConfig } from '@/app/services'
import { useAppStore } from '@/app/stores/app'
import { useClubMembership, useMyPurchases } from '@/app/queries'
import { formatPoints } from '@/shared/lib/money'
import { cx } from '@/shared/lib/cx'
import AccountAccess from './AccountAccess'
import PurchaseList from './PurchaseList'
import { ACCOUNT_SECTIONS, sectionPath, type AccountSection } from './accountSections'
import { initials, levelTone } from './clubLevels'
import { useSignOut } from './useSignOut'
import { ClubSection, FavoritesSection, PaymentSection, PersonalSection, PurchasesSection, SettingsSection } from './MemberSections'
import styles from './AccountView.module.css'

export default function AccountView() {
  const signedIn = useAppStore(state => state.session.kind === 'customer')
  return signedIn ? <MemberArea /> : <GuestArea />
}

function GuestArea() {
  const config = useConfig()
  const purchases = useMyPurchases()
  return (
    <div className={`container page ${styles.grid}`}>
      <section className={`card ${styles.access}`} aria-label="Acceso al Club">
        {config.features.accounts
          ? <AccountAccess />
          : (
            <>
              <p className="eyebrow">Mi cuenta</p>
              <h1>Tus compras</h1>
              <p className="muted">El acceso con correo no está disponible por ahora. Aquí ves las compras hechas desde este navegador; tus boletos también llegan por correo.</p>
            </>
          )}
      </section>
      <section className={styles.purchases} aria-labelledby="mis-compras">
        <h2 id="mis-compras">Mis compras</h2>
        <p className="muted">Se muestran las compras hechas desde este navegador. Inicia sesión para ver las de tu cuenta Club.</p>
        <StateView loading={purchases.isPending} error={purchases.error} empty={!purchases.data?.length} skeleton="rows"
          emptyTitle="Sin compras" emptyText="Tus boletos y pedidos aparecerán aquí." onRetry={() => void purchases.refetch()}>
          <PurchaseList purchases={purchases.data ?? []} />
        </StateView>
      </section>
    </div>
  )
}

const SECTIONS: Record<AccountSection, () => JSX.Element> = {
  informacion: PersonalSection,
  club: ClubSection,
  compras: PurchasesSection,
  favoritos: FavoritesSection,
  pagos: PaymentSection,
  ajustes: SettingsSection
}

function MemberArea() {
  const { seccion } = useParams()
  const membership = useClubMembership()
  const name = useAppStore(state => state.session.displayName)
  const signOut = useSignOut()
  const member = membership.data
  // En celular el menú es una fila deslizable: la sección elegida se trae a la vista.
  const nav = useRef<HTMLElement>(null)
  useEffect(() => {
    nav.current?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView({ block: 'nearest', inline: 'center' })
  }, [seccion])
  if (seccion && !(seccion in SECTIONS)) return <Navigate to="/mi-cuenta" replace />
  const Section = SECTIONS[(seccion ?? 'club') as AccountSection]
  const firstName = member?.firstName ?? name ?? ''

  return (
    <div className={styles.memberPage}>
      <header className={cx(styles.hero, member && styles[levelTone(member.levelName)])}>
        <div className={`container ${styles.heroInner}`}>
          <span className={styles.avatar} aria-hidden="true">{initials(firstName, member?.lastName ?? '')}</span>
          <div>
            <h1>Bienvenido, {firstName || 'socio'}</h1>
            {member
              ? <p><strong>{formatPoints(member.pointsBalanceCents)}</strong> puntos · Nivel <strong>{member.levelName}</strong></p>
              : <p>{membership.isPending ? 'Cargando tu Club…' : 'No pudimos cargar tu Club.'}</p>}
          </div>
        </div>
      </header>
      <div className={`container ${styles.member}`}>
        <nav ref={nav} className={styles.side} aria-label="Mi cuenta">
          {ACCOUNT_SECTIONS.map(item => (
            <NavLink key={item.id} to={sectionPath(item.id)}
              className={({ isActive }) => cx(styles.sideLink, (isActive || (!seccion && item.id === 'club')) && styles.active)}>
              <item.icon size={19} aria-hidden="true" /> <span>{item.label}</span>
            </NavLink>
          ))}
          <button type="button" className={cx(styles.sideLink, styles.signOut)} onClick={() => void signOut()}>
            <LogOut size={19} aria-hidden="true" /> <span>Cerrar sesión</span>
          </button>
        </nav>
        <div className={styles.content}>
          <StateView loading={membership.isPending} error={membership.error} skeleton="block" onRetry={() => void membership.refetch()}>
            <Section />
          </StateView>
          <p className={`muted ${styles.note}`}>
            Proyecto universitario inspirado en Club Cinépolis, sin relación con la empresa. <Link to="/club">Conoce los beneficios del Club</Link>.
          </p>
        </div>
      </div>
    </div>
  )
}
