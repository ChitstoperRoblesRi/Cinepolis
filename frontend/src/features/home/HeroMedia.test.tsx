import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import type { Movie } from '@/domain/models'
import HeroMedia from './HeroMedia'

let counter = 0
/** Cada prueba usa un tráiler distinto: los que fallan se recuerdan durante la visita. */
const movie = (): Movie => ({
  id: '1', slug: 'una', title: 'Una', synopsis: '', durationMinutes: 100, rating: { code: 'A', description: '' }, genres: [],
  isSpecialEvent: false, releaseDate: '2030-01-01', stage: 'now-showing', cast: [], accent: '#000',
  posterUrl: null, backdropUrl: 'https://ejemplo.com/banner.jpg', trailerUrl: `https://ejemplo.com/trailer-${++counter}.mp4`
})

function setVideo(video: HTMLVideoElement, props: Record<string, unknown>) {
  for (const [key, value] of Object.entries(props)) Object.defineProperty(video, key, { configurable: true, value })
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: true, media: query, addEventListener: () => {}, removeEventListener: () => {} }))
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('tráiler de la portada', () => {
  it('usa la imagen si el navegador solo puede reproducir el audio (HEVC sin soporte)', () => {
    const { container } = render(<HeroMedia movie={movie()} />)
    const video = container.querySelector('video')!
    setVideo(video, { videoWidth: 0, videoHeight: 0 })
    fireEvent(video, new Event('loadedmetadata'))
    expect(container.querySelector('video')).toBeNull()
    expect(container.querySelector('img')?.getAttribute('src')).toBe('https://ejemplo.com/banner.jpg')
  })

  it('usa la imagen si el tráiler es 4K', () => {
    const { container } = render(<HeroMedia movie={movie()} />)
    const video = container.querySelector('video')!
    setVideo(video, { videoWidth: 3840, videoHeight: 2160 })
    fireEvent(video, new Event('loadedmetadata'))
    expect(container.querySelector('video')).toBeNull()
  })

  it('usa la imagen si no empieza a reproducirse a tiempo', () => {
    const { container } = render(<HeroMedia movie={movie()} />)
    act(() => { vi.advanceTimersByTime(12_000) })
    expect(container.querySelector('video')).toBeNull()
  })

  it('usa la imagen si avanza el tiempo pero no aparecen cuadros nuevos', () => {
    const { container } = render(<HeroMedia movie={movie()} />)
    const video = container.querySelector('video')!
    setVideo(video, { videoWidth: 1920, videoHeight: 1080, paused: false, getVideoPlaybackQuality: () => ({ totalVideoFrames: 1 }) })
    fireEvent(video, new Event('loadedmetadata'))
    fireEvent(video, new Event('playing'))
    act(() => { vi.advanceTimersByTime(2500) })
    expect(container.querySelector('video')).toBeNull()
  })

  it('conserva el video cuando se reproduce con normalidad', () => {
    const { container } = render(<HeroMedia movie={movie()} />)
    const video = container.querySelector('video')!
    let frames = 0
    setVideo(video, { videoWidth: 1920, videoHeight: 1080, paused: false, getVideoPlaybackQuality: () => ({ totalVideoFrames: (frames += 60) }) })
    fireEvent(video, new Event('loadedmetadata'))
    fireEvent(video, new Event('playing'))
    act(() => { vi.advanceTimersByTime(10_000) })
    expect(container.querySelector('video')).not.toBeNull()
  })

  it('muestra la imagen mientras carga y el tráiler aparece cuando ya pinta cuadros', () => {
    const { container } = render(<HeroMedia movie={movie()} />)
    const video = container.querySelector('video')!
    expect(container.querySelector('img')).not.toBeNull()
    expect(video.className).not.toMatch(/ready/)
    let frames = 0
    setVideo(video, { videoWidth: 1920, videoHeight: 1080, paused: false, getVideoPlaybackQuality: () => ({ totalVideoFrames: (frames += 30) }) })
    fireEvent(video, new Event('loadedmetadata'))
    fireEvent(video, new Event('playing'))
    act(() => { vi.advanceTimersByTime(500) })
    expect(container.querySelector('video')!.className).toMatch(/ready/)
  })
})
