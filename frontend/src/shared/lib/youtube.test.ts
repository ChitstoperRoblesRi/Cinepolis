import { describe, expect, it } from 'vitest'
import { youtubeEmbedUrl, youtubeId } from './youtube'

describe('tráileres de YouTube', () => {
  it('reconoce los formatos de enlace de YouTube', () => {
    expect(youtubeId('https://www.youtube.com/watch?v=xhFW9lTO5EU')).toBe('xhFW9lTO5EU')
    expect(youtubeId('https://youtu.be/IioVs3d4Czg')).toBe('IioVs3d4Czg')
    expect(youtubeId('https://youtu.be/IioVs3d4Czg?si=abc')).toBe('IioVs3d4Czg')
    expect(youtubeId('https://www.youtube.com/embed/xhFW9lTO5EU')).toBe('xhFW9lTO5EU')
    expect(youtubeId('https://www.youtube.com/shorts/xhFW9lTO5EU')).toBe('xhFW9lTO5EU')
  })

  it('no confunde otros videos ni enlaces mal formados', () => {
    expect(youtubeId('https://pimcore-content.cinepolis.com/trailer.mp4')).toBeNull()
    expect(youtubeId('https://www.youtube.com/watch?v=corto')).toBeNull()
    expect(youtubeId('no es una url')).toBeNull()
    expect(youtubeId(null)).toBeNull()
  })

  it('el fondo va sin sonido, sin controles y en bucle', () => {
    const url = new URL(youtubeEmbedUrl('xhFW9lTO5EU', { background: true }))
    expect(url.hostname).toBe('www.youtube-nocookie.com')
    expect(url.searchParams.get('mute')).toBe('1')
    expect(url.searchParams.get('controls')).toBe('0')
    expect(url.searchParams.get('playlist')).toBe('xhFW9lTO5EU')
    expect(new URL(youtubeEmbedUrl('xhFW9lTO5EU')).searchParams.get('mute')).toBeNull()
  })
})
