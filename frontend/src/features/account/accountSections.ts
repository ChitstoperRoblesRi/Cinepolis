/** Secciones de Mi cuenta: el menú del botón de usuario y el menú vertical de la página llevan a ellas. */
import { CreditCard, Heart, IdCard, Receipt, Settings, UserRound, type LucideIcon } from 'lucide-react'

export type AccountSection = 'informacion' | 'club' | 'compras' | 'favoritos' | 'pagos' | 'ajustes'

export const ACCOUNT_SECTIONS: { id: AccountSection; label: string; icon: LucideIcon }[] = [
  { id: 'informacion', label: 'Información personal', icon: UserRound },
  { id: 'club', label: 'Club Cinépolis', icon: IdCard },
  { id: 'compras', label: 'Mis compras', icon: Receipt },
  { id: 'favoritos', label: 'Favoritos', icon: Heart },
  { id: 'pagos', label: 'Métodos de pago', icon: CreditCard },
  { id: 'ajustes', label: 'Ajustes', icon: Settings }
]

export const sectionPath = (id: AccountSection) => `/mi-cuenta/${id}`
