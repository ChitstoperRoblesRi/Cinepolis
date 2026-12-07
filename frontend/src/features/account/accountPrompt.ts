/** Ventana de acceso al Club (iniciar sesión, crear cuenta o vincular tarjeta), que se abre desde cualquier parte. */
import { createStore, useStore } from 'zustand'

export type AccountView = 'welcome' | 'login' | 'register' | 'link'

const store = createStore<{ view: AccountView | null }>(() => ({ view: null }))

export const openAccount = (view: AccountView = 'welcome') => store.setState({ view })
export const closeAccount = () => store.setState({ view: null })
export const useAccountDialog = () => useStore(store, state => state.view)
