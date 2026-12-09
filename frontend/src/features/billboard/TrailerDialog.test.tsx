import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { ConfigContext } from '@/app/services'
import type { AppConfig } from '@/app/config'
import TrailerDialog from './TrailerDialog'

const cdn = 'https://pimcore-content.cinepolis.com/assets/Mexico/Tickets/Movies/Pelicula/Es/trailer.mp4'
const config = { apiMode: 'cinepolis', apiBaseUrl: '/api/v1/' } as AppConfig

function showTrailer(url: string) {
  return render(<ConfigContext value={config}>
    <TrailerDialog movieId="708" title="La película" url={url} open onClose={() => {}} />
  </ConfigContext>)
}

afterEach(cleanup)

describe('reproductor de tráiler', () => {
  it('cambia a la versión compatible cuando el original solo tiene audio en el navegador', () => {
    const { container } = showTrailer(cdn)
    const video = container.querySelector('video')!
    expect(video.getAttribute('src')).toBe(cdn)
    Object.defineProperty(video, 'videoWidth', { value: 0 })
    fireEvent.loadedMetadata(video)
    const fallback = container.querySelector('video')!
    expect(fallback.getAttribute('src')).toBe('/api/v1/peliculas/708/trailer-compatible')
    expect(screen.getByRole('status').textContent).toContain('Preparando')
    fireEvent.error(fallback)
    expect(screen.getByRole('link', { name: 'Abrir el vídeo original' }).getAttribute('href')).toBe(cdn)
  })

  it('conserva el reproductor y permite abrir YouTube cuando la incrustación está restringida', () => {
    showTrailer('https://youtu.be/xhFW9lTO5EU')
    expect(screen.getByTitle('Tráiler de La película').getAttribute('src')).toContain('youtube-nocookie.com/embed/xhFW9lTO5EU')
    expect(screen.getByRole('link', { name: 'Abrir en YouTube' }).getAttribute('href')).toBe('https://www.youtube.com/watch?v=xhFW9lTO5EU')
  })
})
