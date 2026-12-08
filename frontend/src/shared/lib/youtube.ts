/**
 * Tráileres de YouTube. La etiqueta `<video>` no puede reproducir una página de YouTube: se incrusta su reproductor
 * (dominio sin cookies de seguimiento, `youtube-nocookie.com`).
 */
const HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be', 'www.youtube-nocookie.com', 'youtube-nocookie.com'])
const ID = /^[\w-]{11}$/

/** Id del video si la URL es de YouTube (`watch?v=`, `youtu.be/`, `embed/`, `shorts/`, `live/`); si no, `null`. */
export function youtubeId(url: string | null | undefined): string | null {
  if (!url) return null
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return null
  }
  if (!HOSTS.has(parsed.hostname)) return null
  const id = parsed.hostname === 'youtu.be'
    ? parsed.pathname.slice(1).split('/')[0]
    : parsed.searchParams.get('v') ?? parsed.pathname.match(/^\/(?:embed|shorts|live)\/([^/?#]+)/)?.[1]
  return id && ID.test(id) ? id : null
}

interface EmbedOptions {
  /** Fondo de la portada: sin sonido, sin controles y en bucle. */
  background?: boolean
}

/** URL del reproductor incrustado. Con `background` arranca solo, en silencio y en bucle. */
export function youtubeEmbedUrl(id: string, { background = false }: EmbedOptions = {}): string {
  const params = new URLSearchParams({ autoplay: '1', playsinline: '1', rel: '0', modestbranding: '1' })
  if (background) {
    params.set('mute', '1')
    params.set('controls', '0')
    params.set('loop', '1')
    // El bucle de un solo video necesita que la lista sea ese mismo video.
    params.set('playlist', id)
    params.set('disablekb', '1')
    params.set('iv_load_policy', '3')
  }
  return `https://www.youtube-nocookie.com/embed/${id}?${params.toString()}`
}
