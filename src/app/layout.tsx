import type { Metadata, Viewport } from 'next'
import '@fontsource-variable/inter/wght.css'
import './globals.css'
import './shell.css'
import './library.css'
import './player.css'
import './settings.css'
import './import.css'
import './stats.css'
export const metadata: Metadata = {
  title: 'MyCasts',
  description: 'Seu acervo pessoal de podcasts',
  applicationName: 'MyCasts',
  robots: { index: false, follow: false },
  icons: { apple: '/brand/icon-180.png', icon: '/brand/icon-32.png' },
  appleWebApp: { capable: true, title: 'MyCasts', statusBarStyle: 'default' },
}
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#101011' },
  ],
}
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <body>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{const t=localStorage.getItem("mc-theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch{}`,
          }}
        />
        {children}
      </body>
    </html>
  )
}
