'use client'

import Link from 'next/link'
import { useState } from 'react'
import { appHref, type Locale } from '../content'
import type { Messages } from '../lib/messages'
import { IconClose, IconMenu } from './Icons'
import { LocaleSwitch } from './LocaleSwitch'

type NavItem = { label: string; to: string }
type Props = {
  locale: Locale
  messages: Messages
  nav: NavItem[]
}

export function MobileMenu({ locale, messages, nav }: Props) {
  const [open, setOpen] = useState(false)
  return (
    <div className="mobile-menu-wrap">
      <button
        type="button"
        className="menu-toggle"
        aria-expanded={open}
        aria-controls="mobile-nav"
        aria-label={open ? messages.nav.closeMenu : messages.nav.openMenu}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? <IconClose /> : <IconMenu />}
      </button>
      <div id="mobile-nav" className="mobile-panel" data-open={open ? 'true' : 'false'}>
        <nav className="nav-links" aria-label={messages.nav.mobile}>
          {nav.map((item) => (
            <Link key={item.to} href={item.to} className="nav-link" onClick={() => setOpen(false)}>
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="mobile-actions">
          <LocaleSwitch
            locale={locale}
            label={messages.nav.language}
            className="lang-switch"
            linkClassName="lang-link"
            onNavigate={() => setOpen(false)}
          />
          <Link href={appHref} className="btn btn-primary" onClick={() => setOpen(false)}>
            {messages.nav.demo}
          </Link>
        </div>
      </div>
    </div>
  )
}
