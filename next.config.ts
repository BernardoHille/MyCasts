import type { NextConfig } from 'next'
const directRSS = process.env.VERCEL === '1' || process.env.NEXT_PUBLIC_RSS_DIRECT === 'true'
const config: NextConfig = {
  env: { NEXT_PUBLIC_RSS_DIRECT: String(directRSS) },
  poweredByHeader: false,
  distDir: process.env.NEXT_PUBLIC_DEMO === 'true' ? '.next-demo' : '.next',
  devIndicators: false,
  agentRules: false,
  experimental: { agentUpgrade: false },
  logging: { incomingRequests: false },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          {
            key: 'Content-Security-Policy',
            value:
              "base-uri 'self'; frame-ancestors 'none'; object-src 'none'; form-action 'self'; worker-src 'self' blob:; media-src 'self' blob:; img-src 'self' data: blob:; script-src 'self' 'unsafe-inline' https://apis.google.com https://*.gstatic.com" +
              (process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : ''),
          },
        ],
      },
      {
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          {
            key: 'Content-Security-Policy',
            value: directRSS
              ? "default-src 'self'; connect-src 'self' https:"
              : "default-src 'self'; connect-src 'self' https://www.googleapis.com https://content.googleapis.com",
          },
        ],
      },
      {
        source: '/api/:path*',
        headers: [
          { key: 'Cache-Control', value: 'private, no-store' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
        ],
      },
    ]
  },
}
export default config
