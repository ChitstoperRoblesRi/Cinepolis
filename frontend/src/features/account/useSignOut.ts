import { useNavigate } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { useServices } from '@/app/services'
import { appStore } from '@/app/stores/app'
import { emptyCart } from '@/app/freshStart'
import { toast } from '@/shared/feedback'

/** Cierra la sesión del Club, vacía el carrito, olvida lo que se consultó con ella y regresa al inicio. */
export function useSignOut() {
  const { account, checkout } = useServices()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  return async () => {
    appStore.getState().setSession(await account.signOut())
    await emptyCart(checkout)
    queryClient.clear()
    toast('Sesión cerrada.', 'info')
    void navigate('/')
  }
}
