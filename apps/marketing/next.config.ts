import type { NextConfig } from 'next'
import createNextIntlPlugin from 'next-intl/plugin'

const withNextIntl = createNextIntlPlugin('./i18n.ts')

const nextConfig: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  reactStrictMode: true,
  transpilePackages: ['@managie/brand', '@managie/domain', '@managie/fixtures', '@managie/i18n'],
  async redirects() {
    const target =
      process.env.NEXT_PUBLIC_APP_URL?.trim() ||
      process.env.PUBLIC_WEB_URL?.trim() ||
      'http://127.0.0.1:5173'
    return [
      {
        source: '/app',
        destination: `${target.replace(/\/$/, '')}/home?demo=1`,
        permanent: false,
      },
    ]
  },
}

export default withNextIntl(nextConfig)
