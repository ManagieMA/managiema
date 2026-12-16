'use client'

import Link from 'next/link'
import { useState } from 'react'
import { appHref, type Locale } from '../content'
import type { Messages } from '../lib/messages'
import { IconClose, IconMenu } from './Icons'
import { LocaleSwitch } from './LocaleSwitch'
import { NavLinks, type NavItem } from './NavLinks'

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
        <div className="container">
          <NavLinks
            items={nav}
            label={messages.nav.mobile}
            className="nav-links"
            linkClassName="nav-link"
            onNavigate={() => setOpen(false)}
          />
          <div className="mobile-actions">
            <LocaleSwitch
              locale={locale}
              label={messages.nav.language}
              onNavigate={() => setOpen(false)}
            />
            <Link href={appHref} className="btn btn-primary" onClick={() => setOpen(false)}>
              {messages.nav.demo}
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}
