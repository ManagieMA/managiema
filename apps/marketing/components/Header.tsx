import Link from 'next/link'
import { appHref, href, type Locale } from '../content'
import type { Messages } from '../lib/messages'
import { Logo } from './Logo'
import { MobileMenu } from './MobileMenu'
import { NavLinks } from './NavLinks'
import { LocaleSwitch } from './LocaleSwitch'

type Props = {
  locale: Locale
  messages: Messages
}

export function Header({ locale, messages }: Props) {
  const nav = [
    { label: messages.nav.home, to: href(locale) },
    { label: messages.nav.tools, to: href(locale, '/tools') },
    { label: messages.nav.pricing, to: href(locale, '/pricing') },
    { label: messages.nav.about, to: href(locale, '/about') },
    { label: messages.nav.contact, to: href(locale, '/contact') },
  ]
  return (
    <header className="site-header">
      <div className="container nav">
        <Link href={href(locale)} className="brand" aria-label="managie.ma">
          <Logo priority />
        </Link>
        <NavLinks
          items={nav}
          label={messages.nav.main}
          className="nav-links nav-links-desktop"
          linkClassName="nav-link"
        />
        <div className="nav-actions nav-actions-desktop">
          <LocaleSwitch locale={locale} label={messages.nav.language} />
          <Link href={appHref} className="btn btn-primary">
            {messages.nav.demo}
          </Link>
        </div>
        <MobileMenu locale={locale} messages={messages} nav={nav} />
      </div>
    </header>
  )
}
