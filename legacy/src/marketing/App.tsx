import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  isLocale,
  localeInfo,
  locales,
  siteUrl,
  tools,
  type Locale,
  type ToolSlug,
} from './content'
import { AppContext } from './context'
import { Footer, Header } from './components'
import { getMessages } from './i18n'
import {
  AboutPage,
  ContactPage,
  HomePage,
  LegalPage,
  NotFoundPage,
  PricingPage,
  ToolPage,
  ToolsPage,
} from './pages'

type Route =
  | { page: 'home' }
  | { page: 'tools' }
  | { page: 'tool'; slug: ToolSlug }
  | { page: 'pricing' }
  | { page: 'about' }
  | { page: 'contact' }
  | { page: 'legal'; kind: 'privacy' | 'terms' }
  | { page: 'notFound' }

type Location = {
  locale: Locale
  rest: string
  route: Route
  hash: string
}

function routeFor(rest: string): Route {
  const segments = rest.split('/').filter(Boolean).map(decodeURIComponent)
  if (!segments.length) return { page: 'home' }
  if (segments[0] === 'tools') {
    if (segments.length === 1) return { page: 'tools' }
    if (segments.length === 2 && (tools as readonly string[]).includes(segments[1])) {
      return { page: 'tool', slug: segments[1] as ToolSlug }
    }
  }
  if (segments.length === 1) {
    if (segments[0] === 'pricing') return { page: 'pricing' }
    if (segments[0] === 'about') return { page: 'about' }
    if (segments[0] === 'contact') return { page: 'contact' }
  }
  if (segments[0] === 'legal' && segments.length === 2) {
    if (segments[1] === 'privacy' || segments[1] === 'terms') {
      return { page: 'legal', kind: segments[1] }
    }
  }
  return { page: 'notFound' }
}

function parsePath(pathname: string): { locale: Locale; rest: string; route: Route; redirect?: string } {
  const segments = pathname.split('/').filter(Boolean)
  const first = segments[0]
  if (!first || !isLocale(first)) {
    const rawRest = pathname.replace(/\/+$/, '')
    const rest = rawRest === '' ? '' : rawRest
    return { locale: 'fr', rest, route: routeFor(rest), redirect: `/fr${rest}` }
  }
  const restSegments = segments.slice(1)
  const rest = restSegments.length ? `/${restSegments.join('/')}` : ''
  return { locale: first, rest, route: routeFor(rest) }
}

function readLocation(): Location {
  const url = new URL(window.location.pathname + window.location.search + window.location.hash, window.location.origin)
  const parsed = parsePath(url.pathname)
  if (parsed.redirect) {
    window.history.replaceState(null, '', parsed.redirect + url.search + url.hash)
  }
  return { locale: parsed.locale, rest: parsed.rest, route: parsed.route, hash: url.hash }
}

function pageMeta(route: Route, t: ReturnType<typeof getMessages>): { title: string; description: string } {
  switch (route.page) {
    case 'home':
      return t.meta.home
    case 'tools':
      return t.meta.tools
    case 'tool': {
      const copy = t.toolPages[route.slug]
      return { title: `${copy.name} — managie.ma`, description: copy.lead }
    }
    case 'pricing':
      return t.meta.pricing
    case 'about':
      return t.meta.about
    case 'contact':
      return t.meta.contact
    case 'legal':
      return route.kind === 'privacy' ? t.meta.privacy : t.meta.terms
    default:
      return t.meta.notFound
  }
}

function setMeta(attribute: 'name' | 'property', key: string, content: string) {
  let tag = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`)
  if (!tag) {
    tag = document.createElement('meta')
    tag.setAttribute(attribute, key)
    document.head.appendChild(tag)
  }
  tag.setAttribute('content', content)
}

function setLink(selector: string, attributes: Record<string, string>) {
  let tag = document.head.querySelector<HTMLLinkElement>(selector)
  if (!tag) {
    tag = document.createElement('link')
    document.head.appendChild(tag)
  }
  for (const [key, value] of Object.entries(attributes)) tag.setAttribute(key, value)
}

function applySeo(locale: Locale, rest: string, route: Route, t: ReturnType<typeof getMessages>) {
  const info = localeInfo[locale]
  const meta = pageMeta(route, t)
  const pageUrl = `${siteUrl}/${locale}${rest}`
  document.documentElement.lang = info.lang
  document.documentElement.dir = info.dir
  document.title = meta.title
  setMeta('name', 'description', meta.description)
  setLink('link[rel="canonical"]', { rel: 'canonical', href: pageUrl })
  for (const code of locales) {
    setLink(`link[rel="alternate"][hreflang="${code}"]`, {
      rel: 'alternate',
      hreflang: code,
      href: `${siteUrl}/${code}${rest}`,
    })
  }
  setLink('link[rel="alternate"][hreflang="x-default"]', {
    rel: 'alternate',
    hreflang: 'x-default',
    href: `${siteUrl}/fr${rest}`,
  })
  const image = `${siteUrl}/og-image-light-1200x630.png`
  setMeta('property', 'og:type', 'website')
  setMeta('property', 'og:site_name', 'managie.ma')
  setMeta('property', 'og:title', meta.title)
  setMeta('property', 'og:description', meta.description)
  setMeta('property', 'og:url', pageUrl)
  setMeta('property', 'og:locale', info.og)
  setMeta('property', 'og:image', image)
  setMeta('property', 'og:image:width', '1200')
  setMeta('property', 'og:image:height', '630')
  setMeta('property', 'og:image:alt', 'managie.ma')
  setMeta('name', 'twitter:card', 'summary_large_image')
  setMeta('name', 'twitter:title', meta.title)
  setMeta('name', 'twitter:description', meta.description)
  setMeta('name', 'twitter:image', image)

  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': `${siteUrl}/#organization`,
        name: 'managie.ma',
        url: siteUrl,
        logo: `${siteUrl}/icon-512.png`,
        email: t.common.email,
        address: {
          '@type': 'PostalAddress',
          addressLocality: 'Casablanca',
          addressCountry: 'MA',
        },
      },
      {
        '@type': 'SoftwareApplication',
        name: 'managie.ma',
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Web',
        url: `${siteUrl}/fr`,
        inLanguage: ['fr', 'ar', 'en'],
        publisher: { '@id': `${siteUrl}/#organization` },
        offers: [
          { '@type': 'Offer', name: t.plans.items.essentiel.name, price: '0', priceCurrency: 'MAD' },
          { '@type': 'Offer', name: t.plans.items.pro.name, price: '299', priceCurrency: 'MAD' },
          { '@type': 'Offer', name: t.plans.items.business.name, price: '799', priceCurrency: 'MAD' },
        ],
      },
    ],
  }
  let script = document.getElementById('ld-json')
  if (!script) {
    script = document.createElement('script')
    script.id = 'ld-json'
    script.setAttribute('type', 'application/ld+json')
    document.head.appendChild(script)
  }
  script.textContent = JSON.stringify(ld)
}

export function App() {
  const [location, setLocation] = useState<Location>(readLocation)

  const t = useMemo(() => getMessages(location.locale), [location.locale])

  const navigate = useCallback((to: string) => {
    const url = new URL(to, window.location.origin)
    window.history.pushState(null, '', url.pathname + url.search + url.hash)
    setLocation(readLocation())
  }, [])

  useEffect(() => {
    const onPop = () => setLocation(readLocation())
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  // Client-side navigation for internal links.
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const target = event.target as Element | null
      const anchor = target?.closest('a')
      if (!anchor) return
      const link = anchor.getAttribute('href')
      if (!link || anchor.target || anchor.hasAttribute('download')) return
      if (anchor.dataset.native === 'true') return
      if (!link.startsWith('/') || link.startsWith('//')) return
      if (link.startsWith('/app') || link.startsWith('/api')) return
      event.preventDefault()
      navigate(link)
    }
    document.addEventListener('click', onClick)
    return () => document.removeEventListener('click', onClick)
  }, [navigate])

  useEffect(() => {
    applySeo(location.locale, location.rest, location.route, t)
    document.body.dataset.ready = 'true'
  }, [location, t])

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const frame = window.requestAnimationFrame(() => {
      if (location.hash) {
        const id = decodeURIComponent(location.hash.slice(1))
        const element = document.getElementById(id)
        if (element) {
          element.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
          return
        }
      }
      window.scrollTo(0, 0)
    })
    return () => window.cancelAnimationFrame(frame)
  }, [location])

  const contextValue = useMemo(
    () => ({
      locale: location.locale,
      t,
      rest: location.rest,
      path: location.rest || '/',
      navigate,
    }),
    [location.locale, location.rest, t, navigate],
  )

  let page
  switch (location.route.page) {
    case 'home':
      page = <HomePage />
      break
    case 'tools':
      page = <ToolsPage />
      break
    case 'tool':
      page = <ToolPage slug={location.route.slug} />
      break
    case 'pricing':
      page = <PricingPage />
      break
    case 'about':
      page = <AboutPage />
      break
    case 'contact':
      page = <ContactPage />
      break
    case 'legal':
      page = <LegalPage kind={location.route.kind} />
      break
    default:
      page = <NotFoundPage />
  }

  return (
    <AppContext.Provider value={contextValue}>
      <a className="skip-link" href="#main">
        {t.common.skip}
      </a>
      <Header />
      <main id="main" tabIndex={-1}>
        {page}
      </main>
      <Footer />
    </AppContext.Provider>
  )
}
