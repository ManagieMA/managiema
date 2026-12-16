'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { href, localeInfo, locales, type Locale } from '../content'
import { IconCheck, IconChevron, IconGlobe } from './Icons'

type Props = {
  locale: Locale
  label: string
  className?: string
  variant?: 'light' | 'dark'
  onNavigate?: () => void
}

export function LocaleSwitch({ locale, label, className, variant = 'light', onNavigate }: Props) {
  const pathname = usePathname() || href(locale)
  const rest = pathname.replace(/^\/(fr|ar|en)(?=\/|$)/, '')
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDetailsElement>(null)

  useEffect(() => {
    if (!open) return

    function onPointerDown(event: PointerEvent) {
      if (root.current && !root.current.contains(event.target as Node)) setOpen(false)
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      setOpen(false)
      root.current?.querySelector<HTMLElement>('summary')?.focus()
    }

    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return (
    <details
      ref={root}
      className={[className, 'lang-switch', `lang-switch-${variant}`].filter(Boolean).join(' ')}
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="lang-summary" title={label}>
        <IconGlobe className="lang-globe" />
        <span className="lang-summary-name">{localeInfo[locale].label}</span>
        <span className="lang-summary-code" aria-hidden="true">
          {locale.toUpperCase()}
        </span>
        <IconChevron className="lang-chevron" />
      </summary>
      <div className="lang-menu" role="group" aria-label={label}>
        {locales.map((l) => {
          const active = l === locale
          return (
            <Link
              key={l}
              href={href(l, rest)}
              className="lang-option"
              lang={localeInfo[l].lang}
              hrefLang={localeInfo[l].lang}
              aria-current={active ? 'true' : undefined}
              onClick={() => {
                setOpen(false)
                onNavigate?.()
              }}
            >
              <span className="lang-option-name">{localeInfo[l].label}</span>
              <span className="lang-option-code" aria-hidden="true">
                {l.toUpperCase()}
              </span>
              {active ? <IconCheck /> : null}
            </Link>
          )
        })}
      </div>
    </details>
  )
}
