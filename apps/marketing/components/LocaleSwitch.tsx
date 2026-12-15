'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { href, localeInfo, locales, type Locale } from '../content'

type Props = {
  locale: Locale
  label: string
  className?: string
  linkClassName: string
  onNavigate?: () => void
}

export function LocaleSwitch({ locale, label, className, linkClassName, onNavigate }: Props) {
  const pathname = usePathname() || href(locale)
  const rest = pathname.replace(/^\/(fr|ar|en)(?=\/|$)/, '')
  return (
    <div className={className} aria-label={label}>
      {locales.map((l) => (
        <Link
          key={l}
          href={href(l, rest)}
          className={linkClassName}
          aria-current={l === locale ? 'true' : undefined}
          hrefLang={localeInfo[l].lang}
          onClick={onNavigate}
        >
          {l.toUpperCase()}
        </Link>
      ))}
    </div>
  )
}
