/** Ventana de acceso al Club (como en cinepolis.com): se abre con el botón de usuario sin sesión y con los favoritos. */
import { useEffect } from 'react'
import { useLocation } from 'react-router'
import BaseDialog from '@/shared/ui/BaseDialog'
import AccountAccess from './AccountAccess'
import { closeAccount, useAccountDialog } from './accountPrompt'

export default function AccountDialog() {
  const view = useAccountDialog()
  const { pathname } = useLocation()
  // Al ir a otra página (por ejemplo, los términos) la ventana se cierra.
  useEffect(() => { closeAccount() }, [pathname])
  return (
    <BaseDialog open={view !== null} label="Club Cinépolis" size="small" onClose={closeAccount}>
      {/* La clave reinicia el flujo cada vez que se abre en otra vista. */}
      {view && <AccountAccess key={view} initial={view} onDone={closeAccount} />}
    </BaseDialog>
  )
}
