/**
 * Datos del socio que la API todavía no guarda: favoritos, tarjetas guardadas, ajustes y los datos extra del registro
 * (género, código postal, celular). Se guardan en este navegador, separados por cuenta (correo), hasta que el backend
 * tenga endpoints para ellos. De las tarjetas solo se guardan alias, marca, últimos 4 dígitos y vencimiento:
 * nunca el número completo ni el código de seguridad.
 */
import { createStore, useStore } from 'zustand'
import { local } from '@/shared/lib/storage'

const KEY = 'cp-club-member-data'

export interface FavoriteComplex { id: string; name: string }
export interface FavoriteProduct { id: string; name: string; complexId: string | null; imageUrl: string | null; categoryCode: string }
export interface SavedCard { id: string; alias: string; brand: string; last4: string; expires: string }
export interface MemberSettings {
  preferredComplexId: string | null
  promoEmails: boolean
  reminders: boolean
}
export interface MemberExtras { gender: string | null; postalCode: string | null; phone: string | null }

export interface MemberData {
  favoriteComplexes: FavoriteComplex[]
  favoriteProducts: FavoriteProduct[]
  cards: SavedCard[]
  settings: MemberSettings
  extras: MemberExtras
}

export const EMPTY_MEMBER_DATA: MemberData = {
  favoriteComplexes: [],
  favoriteProducts: [],
  cards: [],
  settings: { preferredComplexId: null, promoEmails: true, reminders: true },
  extras: { gender: null, postalCode: null, phone: null }
}

type Store = Record<string, MemberData>

export const memberDataStore = createStore<Store>(() => local.get<Store>(KEY, {}))
memberDataStore.subscribe(state => local.set(KEY, state))

const accountKey = (email: string) => email.trim().toLowerCase()

export function memberData(email: string | null): MemberData {
  if (!email) return EMPTY_MEMBER_DATA
  return { ...EMPTY_MEMBER_DATA, ...memberDataStore.getState()[accountKey(email)] }
}

export function updateMemberData(email: string, change: (current: MemberData) => Partial<MemberData>) {
  const key = accountKey(email)
  memberDataStore.setState(state => {
    const current = { ...EMPTY_MEMBER_DATA, ...state[key] }
    return { ...state, [key]: { ...current, ...change(current) } }
  })
}

export function clearMemberData(email: string) {
  const key = accountKey(email)
  memberDataStore.setState(state => {
    const { [key]: _removed, ...rest } = state
    return rest
  }, true)
}

export function useMemberData(email: string | null): MemberData {
  return useStore(memberDataStore, state => email ? state[accountKey(email)] : undefined) ?? (email ? memberData(email) : EMPTY_MEMBER_DATA)
}

/** Marca o quita un favorito. Devuelve si quedó guardado. */
export function toggleFavoriteComplex(email: string, complex: FavoriteComplex): boolean {
  const saved = memberData(email).favoriteComplexes.some(item => item.id === complex.id)
  updateMemberData(email, current => ({
    favoriteComplexes: saved ? current.favoriteComplexes.filter(item => item.id !== complex.id) : [...current.favoriteComplexes, complex]
  }))
  return !saved
}

export function toggleFavoriteProduct(email: string, product: FavoriteProduct): boolean {
  const saved = memberData(email).favoriteProducts.some(item => item.id === product.id)
  updateMemberData(email, current => ({
    favoriteProducts: saved ? current.favoriteProducts.filter(item => item.id !== product.id) : [...current.favoriteProducts, product]
  }))
  return !saved
}

/** Marca de la tarjeta por sus primeros dígitos (solo para mostrarla). */
export function cardBrand(number: string): string {
  const digits = number.replace(/\D/g, '')
  if (/^4/.test(digits)) return 'Visa'
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'Mastercard'
  if (/^3[47]/.test(digits)) return 'American Express'
  return 'Tarjeta'
}
