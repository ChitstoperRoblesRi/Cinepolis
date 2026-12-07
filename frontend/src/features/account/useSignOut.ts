import { useNavigate } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { useServices } from '@/app/services'
import { appStore } from '@/app/stores/app'
import { toast } from '@/shared/feedback'

/** Cierra la sesión del Club, olvida lo que se consultó con ella y regresa al inicio. */
export function useSignOut() {
  const { account } = useServices()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  return async () => {
    appStore.getState().setSession(await account.signOut())
    queryClient.clear()
    toast('Sesión cerrada.', 'info')
    void navigate('/')
  }
}
