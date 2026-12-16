import type { Metadata } from 'next'
import { href, localeInfo, locales, siteUrl, type Locale } from '../content'
import { getMessages } from './messages'

type PageKey =
  'home' | 'tools' | 'pricing' | 'about' | 'contact' | 'privacy' | 'terms' | 'notices' | 'notFound'

export function absoluteUrl(path: string): string {
  return new URL(path, siteUrl).toString()
}

export function localizedPath(locale: Locale, path = ''): string {
  return href(locale, path)
}

export function alternates(path = '') {
  return {
    canonical: localizedPath('fr', path),
    languages: {
      fr: localizedPath('fr', path),
      ar: localizedPath('ar', path),
      en: localizedPath('en', path),
      'x-default': localizedPath('fr', path),
    },
  }
}

export function buildMetadata(locale: Locale, page: PageKey, path = ''): Metadata {
  const messages = getMessages(locale)
  const meta = messages.meta[page]
  const url = absoluteUrl(localizedPath(locale, path))
  const title = meta.title
  const description = meta.description
  return {
    title,
    description,
    alternates: {
      canonical: url,
      languages: {
        fr: absoluteUrl(localizedPath('fr', path)),
        ar: absoluteUrl(localizedPath('ar', path)),
        en: absoluteUrl(localizedPath('en', path)),
        'x-default': absoluteUrl(localizedPath('fr', path)),
      },
    },
    openGraph: {
      title,
      description,
      url,
      siteName: 'managie.ma',
      locale: localeInfo[locale].og,
      alternateLocale: locales.filter((l) => l !== locale).map((l) => localeInfo[l].og),
      type: 'website',
      images: [
        {
          url: absoluteUrl('/brand/og-image-light-1200x630.png'),
          width: 1200,
          height: 630,
          alt: 'managie.ma',
        },
      ],
    },
    twitter: {
      card: 'summary',
      title,
      description,
      images: [absoluteUrl('/brand/og-image-light-1200x630.png')],
    },
    robots: { index: true, follow: true },
  }
}

export function organizationJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'managie.ma',
    url: siteUrl,
    email: 'contact@managie.ma',
    logo: absoluteUrl('/brand/managie-icon-color.svg'),
    address: {
      '@type': 'PostalAddress',
      addressLocality: 'Casablanca',
      addressCountry: 'MA',
    },
  }
}

export function softwareJsonLd(locale: Locale, description: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'managie.ma',
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web',
    url: absoluteUrl(localizedPath(locale)),
    description,
    inLanguage: localeInfo[locale].lang,
    offers: [
      { '@type': 'Offer', name: 'Essentiel', price: '0', priceCurrency: 'MAD' },
      { '@type': 'Offer', name: 'Pro', price: '299', priceCurrency: 'MAD' },
      { '@type': 'Offer', name: 'Business', price: '799', priceCurrency: 'MAD' },
    ],
  }
}
