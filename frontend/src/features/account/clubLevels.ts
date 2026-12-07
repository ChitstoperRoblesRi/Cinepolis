/** Nivel del socio: relación con los niveles de referencia y su color (las tarjetas de nivel del Club). */
import type { ClubLevel, ClubMembership } from '@/domain/models'
import { normalizeText } from '@/shared/lib/text'

/** Nivel de referencia que corresponde al nombre que guarda la base (por ejemplo, «Club Cinépolis Fan» → Fan). */
export function levelCodeOf(name: string, levels: ClubLevel[]): string | null {
  const wanted = normalizeText(name)
  const matches = levels.filter(level => {
    const own = normalizeText(level.name)
    return wanted === own || wanted.endsWith(` ${own}`)
  })
  return matches.sort((a, b) => b.name.length - a.name.length)[0]?.code ?? null
}

/** Clase de color por nivel: azul (Fan), naranja (Fanático) y morado (Súper Fanático). */
export function levelTone(name: string): 'fan' | 'fanatico' | 'super' {
  const level = normalizeText(name)
  if (level.includes('super')) return 'super'
  if (level.includes('fanatico')) return 'fanatico'
  return 'fan'
}

/** Avance de visitas del semestre: cuántas faltan para el siguiente nivel o, en el más alto, para conservarlo. */
export function visitProgress(member: Pick<ClubMembership, 'visits' | 'nextLevel'>, topLevelVisits = 24) {
  const goal = member.nextLevel?.minVisits ?? topLevelVisits
  const missing = Math.max(0, goal - member.visits)
  const text = member.nextLevel
    ? missing ? `Te ${missing === 1 ? 'falta 1 visita' : `faltan ${missing} visitas`} para ser ${member.nextLevel.name}.` : `Ya cumples las visitas para ser ${member.nextLevel.name}.`
    : missing ? `Te ${missing === 1 ? 'falta 1 visita' : `faltan ${missing} visitas`} para conservar tu nivel el próximo semestre.` : 'Ya aseguraste tu nivel para el próximo semestre.'
  return { goal, missing, value: Math.min(member.visits, goal), text }
}

export const initials = (first: string, last: string) =>
  `${first.trim()[0] ?? ''}${last.trim()[0] ?? ''}`.toUpperCase() || 'CC'
