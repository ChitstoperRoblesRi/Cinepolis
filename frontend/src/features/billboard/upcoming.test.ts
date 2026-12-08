import { describe, expect, it } from 'vitest'
import { upcomingAfter } from './UpcomingMovies'
import type { Movie } from '@/domain/models'

const movie = (id: string, title: string) => ({ id, title }) as Movie

describe('películas en otros días', () => {
  it('lista las que no tienen funciones el día elegido, con su siguiente fecha, de la más próxima a la más lejana', () => {
    const movies = [movie('1', 'Duna'), movie('2', 'Avengers'), movie('3', 'Spider-Man'), movie('4', 'Sin funciones')]
    const dates = { '1': ['2026-12-01'], '2': ['2026-12-16', '2026-12-17'], '3': ['2026-11-30', '2026-12-03'] }
    const list = upcomingAfter(movies, dates, '2026-12-01', new Set(['1']))
    expect(list.map(item => `${item.movie.title}@${item.next}`)).toEqual(['Spider-Man@2026-12-03', 'Avengers@2026-12-16'])
  })

  it('omite las que aún no se estrenan: esas van en Próximamente', () => {
    const movies = [movie('2', 'Avengers'), movie('3', 'Spider-Man')]
    const dates = { '2': ['2026-12-16'], '3': ['2026-12-03'] }
    const list = upcomingAfter(movies, dates, '2026-12-01', new Set(), new Set(['2']))
    expect(list.map(item => item.movie.title)).toEqual(['Spider-Man'])
  })
})
