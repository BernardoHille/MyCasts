import type { MetadataRoute } from 'next'
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'MyCasts',
    short_name: 'MyCasts',
    description: 'Sua coleção de podcasts, inclusive sem internet.',
    lang: 'pt-BR',
    display: 'standalone',
    start_url: '/',
    scope: '/',
    theme_color: '#f32548',
    background_color: '#ffffff',
    icons: [192, 512].flatMap((size) => [
      {
        src: '/brand/icon-' + size + '.png',
        sizes: size + 'x' + size,
        type: 'image/png',
        purpose: 'any' as const,
      },
      {
        src: '/brand/maskable-' + size + '.png',
        sizes: size + 'x' + size,
        type: 'image/png',
        purpose: 'maskable' as const,
      },
    ]),
  }
}
