import { describe, expect, it } from 'vitest'
import { complexDisplayName, formatsOf } from './mappers'
import type * as D from './dto'

describe('nombres de cine', () => {
  it('quita la marca y el VIP (que va como distintivo) y corrige acentos', () => {
    expect(complexDisplayName('Cinepolis VIP Las Americas Xalapa')).toBe('Las Américas Xalapa')
    expect(complexDisplayName('Cinepolis Plaza Las Americas Xalapa')).toBe('Plaza Las Américas Xalapa')
    expect(complexDisplayName('Cinepolis Chedraui Martinez de la Torre')).toBe('Chedraui Martínez de la Torre')
    expect(complexDisplayName('Xalapa Centro')).toBe('Xalapa Centro')
  })
})

describe('formatos de una película', () => {
  it('junta tipos de sala y proyecciones sin repetir, con los códigos de los filtros', () => {
    const formato = (tipoSala: string, nombreFormato: string) => ({ tipoSala, nombreFormato, horarios: [] }) as unknown as D.FormatoDto
    const formats = formatsOf([formato('Tradicional', '2D'), formato('IMAX', '3D'), formato('Tradicional', '3D')])
    expect(formats.map(item => `${item.kind}:${item.code}:${item.name}`)).toEqual([
      'room-type:traditional:Tradicional', 'projection:2d:2D', 'room-type:imax:IMAX', 'projection:3d:3D'
    ])
  })
})
