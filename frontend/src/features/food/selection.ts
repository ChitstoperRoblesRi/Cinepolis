/**
 * Reglas de personalización en la interfaz: solo guían al cliente.
 * El servidor vuelve a validar mínimos, máximos y opciones, y calcula el precio.
 */
import type { ItemSelection, ModifierOption, ModifierRule, Product } from '@/domain/models'
import type { Cents } from '@/shared/lib/money'
import { normalizeText } from '@/shared/lib/text'

/** Folio que llega desde la confirmación de una compra; se usa al pagar alimentos. */
export const PENDING_TICKET_CODE_KEY = 'cp-pending-ticket-code'

export type Choices = Record<string, string[]>

/**
 * Categoría excluida por código o por nombre. La API del equipo usa como código el id numérico
 * de la categoría, así que «promocionales» se reconoce por el nombre.
 */
export function inCategories(category: { code: string; name: string }, list: readonly string[]): boolean {
  const name = normalizeText(category.name)
  return list.some(item => item === category.code || normalizeText(item) === name)
}

export function isComboProduct(product: Product): boolean {
  return inCategories(product.category, ['combos', 'para compartir']) || /combo| \+ /i.test(product.name)
}

/** Opciones que se prefieren al llenar una regla obligatoria sin predeterminadas (nombre sin acentos ni espacios). */
const PREFERRED = ['mantequilla', 'cocacola', 'hotdogindividual', 'hotdogchico', 'hotdogtradicional']

/**
 * Opciones predeterminadas: las marcadas por el catálogo. Si no alcanzan el mínimo, se eligen opciones sin costo
 * extra, primero las preferidas (mantequilla, Coca-Cola, hot dog individual), y después las más baratas, hasta cubrir
 * el mínimo (de feature-mejoras-back). Las reglas opcionales empiezan vacías.
 */
export function defaultChoices(product: Product): Choices {
  return fitChoices(product, Object.fromEntries(product.rules.map(rule => [rule.id, defaultFor(rule)])))
}

function defaultFor(rule: ModifierRule): string[] {
  if (rule.min === 0) return []
  const defaults = rule.options.filter(option => option.isDefault && option.available).map(option => option.id).slice(0, rule.max)
  if (defaults.length >= rule.min) return defaults
  const available = rule.options.filter(option => option.available)
  const included = available.filter(option => option.extraCents <= 0)
  const key = (name: string) => normalizeText(name).replace(/[^a-z0-9]/g, '')
  const preferred = PREFERRED.map(name => included.find(option => key(option.name) === name)).find(option => option !== undefined)
  const extra = available.filter(option => option.extraCents > 0).sort((a, b) => a.extraCents - b.extraCents)
  const ordered = [...(preferred ? [preferred] : []), ...included.filter(option => option !== preferred), ...extra]
  return ordered.slice(0, Math.min(rule.min, rule.max)).map(option => option.id)
}

export function ruleApplies(rule: ModifierRule, choices: Choices): boolean {
  return !rule.appliesToSizes || Object.values(choices).some(ids => ids.some(id => rule.appliesToSizes?.includes(id)))
}

/** Máximo vigente de una regla: el menor entre su máximo y el que impone lo elegido en otras reglas. */
export function maxFor(product: Product, rule: ModifierRule, choices: Choices): number {
  if (!rule.maxByOption) return rule.max
  const limits = product.rules.filter(other => other.id !== rule.id)
    .flatMap(other => choices[other.id] ?? [])
    .flatMap(id => rule.maxByOption?.[id] ?? [])
  return Math.min(rule.max, ...limits)
}

/** Quita lo que sobra cuando un cambio (por ejemplo de tamaño) baja el máximo de otra regla. */
export function fitChoices(product: Product, choices: Choices): Choices {
  const current = Object.fromEntries(product.rules.map(rule => [rule.id, rule.fixedSelection
    ? rule.options.filter(option => option.available && option.isDefault).map(option => option.id)
    : (choices[rule.id] ?? []).filter(id => rule.options.some(option => option.id === id && option.available))]))
  return Object.fromEntries(product.rules.map(rule => [rule.id,
    ruleApplies(rule, current) ? current[rule.id]!.slice(0, maxFor(product, rule, current)) : []]))
}

/** Cambiar de canasta restablece exclusivamente los sabores vinculados a ese tamaño por la API. */
export function changeChoices(product: Product, choices: Choices, rule: ModifierRule, ids: string[]): Choices {
  const next = { ...choices, [rule.id]: ids }
  if (rule.kind === 'size' && ids.length === 1 && choices[rule.id]?.[0] !== ids[0]) {
    for (const flavor of product.rules) {
      if (ruleApplies(flavor, next) && !ruleApplies(flavor, choices)) next[flavor.id] = defaultFor(flavor)
      if (flavor.kind !== 'flavor' || flavor.maxByOption?.[ids[0]!] === undefined) continue
      const butter = flavor.options.find(o => o.available && normalizeText(o.name).trim() === 'mantequilla')
      next[flavor.id] = butter ? [butter.id] : []
    }
  }
  return fitChoices(product, next)
}

export function ruleProblem(rule: ModifierRule, picked: string[], max = rule.max): string | null {
  if (picked.length < rule.min) return rule.min === 1 ? 'Elige una opción.' : `Elige al menos ${rule.min}.`
  if (picked.length > max) return `Elige como máximo ${max}.`
  if (picked.some(id => !rule.options.some(option => option.id === id && option.available))) return 'Elige una opción disponible.'
  return null
}

export function isComplete(product: Product, choices: Choices): boolean {
  return product.available && product.rules.every(rule => !ruleApplies(rule, choices) ||
    !ruleProblem(rule, choices[rule.id] ?? [], maxFor(product, rule, choices)))
}

/** Estimación para mostrar. Al repartir sabores no hay cargo extra, igual que en el servidor. */
export function optionExtraCents(option: ModifierOption, selectedIds: string[]): Cents {
  return selectedIds.map(id => option.extraCentsByOption?.[id]).find(amount => amount !== undefined) ?? option.extraCents
}

export function estimateCents(product: Product, choices: Choices): Cents {
  const selectedIds = Object.values(choices).flat()
  return product.basePriceCents + product.rules.reduce((sum, rule) => {
    const picked = rule.options.filter(option => (choices[rule.id] ?? []).includes(option.id))
    if (rule.allowSplit && picked.length > 1) return sum
    if (rule.chargeHighest) return sum + Math.max(0, ...picked.map(option => optionExtraCents(option, selectedIds)))
    return sum + picked.reduce((total, option) => total + optionExtraCents(option, selectedIds), 0)
  }, 0)
}

/**
 * Precio «Desde»: el de la combinación válida más barata. Algunos productos tienen precio de portada $0 y el costo
 * real está en una regla obligatoria (por ejemplo, el sabor de M&M's®), así que la portada sola no sirve.
 */
export function fromPriceCents(product: Product): Cents {
  const choices: Choices = Object.fromEntries(product.rules.map(rule => {
    const available = rule.options.filter(option => option.available).sort((a, b) => a.extraCents - b.extraCents)
    const needed = Math.min(rule.min, rule.max)
    // Una opción opcional que baja el precio (una variante más barata) también cuenta.
    const cheaper = rule.min === 0 && available[0] && available[0].extraCents < 0 ? [available[0]] : []
    return [rule.id, (needed > 0 ? available.slice(0, needed) : cheaper).map(option => option.id)]
  }))
  return Math.max(0, estimateCents(product, fitChoices(product, choices)))
}

export function describe(product: Product, choices: Choices): string {
  return product.rules.map(rule => {
    const names = rule.options.filter(option => (choices[rule.id] ?? []).includes(option.id)).map(option => option.name)
    if (!names.length) return ''
    return rule.allowSplit && names.length > 1 ? `${names.join(' y ')} (mitad y mitad)` : names.join(', ')
  }).filter(Boolean).join(' · ')
}

export function toSelection(product: Product, choices: Choices, quantity: number): ItemSelection {
  return {
    productId: product.id,
    quantity,
    choices: product.rules.map(rule => ({ ruleId: rule.id, optionIds: choices[rule.id] ?? [] }))
  }
}
