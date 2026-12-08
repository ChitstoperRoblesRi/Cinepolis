/**
 * Productos que incluye un combo, para personalizarlo por pasos. Cada regla del catálogo pertenece a un producto del
 * combo: su título es «<producto>: <acción>» (por ejemplo, «Refresco 2: SELECCIONA EL SABOR»; ver \`modifierTitle\` en el
 * adaptador). Las reglas se agrupan por ese producto, en el orden en que aparecen.
 */
import type { ModifierRule, Product } from '@/domain/models'
import type { Choices } from './selection'

export interface ComboPart {
  /** Nombre del producto dentro del combo («Palomitas 1», «Refresco 2»). */
  name: string
  rules: ModifierRule[]
  /** Sin nada que elegir (cada regla tiene a lo más una opción disponible): se muestra como «Incluido». */
  fixed: boolean
}

/** Separa «Refresco 2: SELECCIONA EL SABOR» en el producto y la acción; sin «: », todo es la acción. */
export function splitRuleTitle(title: string, fallback: string): { part: string; action: string } {
  const at = title.lastIndexOf(': ')
  return at > 0 ? { part: title.slice(0, at).trim(), action: title.slice(at + 2).trim() } : { part: fallback, action: title }
}

export function comboParts(product: Product): ComboPart[] {
  const parts: ComboPart[] = []
  for (const rule of product.rules) {
    const { part } = splitRuleTitle(rule.title, product.name)
    let entry = parts.find(item => item.name === part)
    if (!entry) {
      entry = { name: part, rules: [], fixed: true }
      parts.push(entry)
    }
    entry.rules.push(rule)
    if (rule.options.filter(option => option.available).length > 1) entry.fixed = false
  }
  return parts
}

/** Lo elegido en un producto del combo, para la lista («Grande · Coca-Cola · Hielo normal»). */
export function describePart(part: ComboPart, choices: Choices): string {
  return part.rules.flatMap(rule => {
    const names = rule.options.filter(option => (choices[rule.id] ?? []).includes(option.id)).map(option => option.name)
    if (!names.length) return []
    return [rule.allowSplit && names.length > 1 ? `${names.join(' y ')} (mitad y mitad)` : names.join(', ')]
  }).join(' · ')
}
