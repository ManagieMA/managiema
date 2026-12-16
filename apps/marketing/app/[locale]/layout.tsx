import type { Metadata } from 'next'
import { Cairo, Inter, Outfit } from 'next/font/google'
import { notFound } from 'next/navigation'
import { NextIntlClientProvider } from 'next-intl'
import { headers } from 'next/headers'
import { setRequestLocale } from 'next-intl/server'
import { isLocale, localeInfo, locales, siteUrl, type Locale } from '../../content'
import { getMessages } from '../../lib/messages'
import { buildMetadata, organizationJsonLd } from '../../lib/seo'
import { Footer } from '../../components/Footer'
import { Header } from '../../components/Header'
import { JsonLd } from '../../components/JsonLd'
import '../globals.css'

const outfit = Outfit({ subsets: ['latin'], variable: '--font-outfit', display: 'swap' })
const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' })
const cairo = Cairo({ subsets: ['arabic', 'latin'], variable: '--font-cairo', display: 'swap' })

type Props = {
  children: React.ReactNode
  params: Promise<{ locale: string }>
}

export function generateStaticParams() {
  return locales.map((locale) => ({ locale }))
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  if (!isLocale(locale)) return {}
  return {
    ...buildMetadata(locale, 'home'),
    metadataBase: new URL(siteUrl),
    icons: {
      icon: [{ url: '/brand/favicon.ico' }, { url: '/brand/favicon.svg', type: 'image/svg+xml' }],
      apple: [{ url: '/brand/apple-touch-icon.png' }],
    },
    manifest: '/site.webmanifest',
  }
}

export default async function LocaleLayout({ children, params }: Props) {
  const { locale: raw } = await params
  if (!isLocale(raw)) notFound()
  const locale: Locale = raw
  setRequestLocale(locale)
  const messages = getMessages(locale)
  const dir = localeInfo[locale].dir
  const nonce = (await headers()).get('x-nonce') ?? undefined
  return (
    <html
      lang={localeInfo[locale].lang}
      dir={dir}
      className={`${outfit.variable} ${inter.variable} ${cairo.variable}`}
    >
      <head>
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Material+Symbols+Rounded:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200&icon_names=arrow_forward,bar_chart,call,check,close,expand_more,group,inventory_2,location_on,mail,menu,public,receipt_long&display=swap"
        />
      </head>
      <body dir={dir}>
        <JsonLd data={organizationJsonLd()} {...(nonce === undefined ? {} : { nonce })} />
        <NextIntlClientProvider locale={locale} messages={messages}>
          <a className="skip-link" href="#content">
            {messages.common.skip}
          </a>
          <Header locale={locale} messages={messages} />
          <main id="content">{children}</main>
          <Footer locale={locale} messages={messages} />
        </NextIntlClientProvider>
      </body>
    </html>
  )
}
