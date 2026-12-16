import type { MetadataRoute } from 'next'
import { href, locales, tools } from '../content'
import { absoluteUrl } from '../lib/seo'

const paths = [
  '',
  '/tools',
  ...tools.map((tool) => `/tools/${tool}`),
  '/pricing',
  '/about',
  '/contact',
  '/legal/privacy',
  '/legal/terms',
  '/legal/notices',
]

export default function sitemap(): MetadataRoute.Sitemap {
  return locales.flatMap((locale) =>
    paths.map((path) => ({
      url: absoluteUrl(href(locale, path)),
      alternates: {
        languages: Object.fromEntries(
          locales.map((alternate) => [alternate, absoluteUrl(href(alternate, path))]),
        ),
      },
    })),
  )
}
