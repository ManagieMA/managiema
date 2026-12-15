import Link from 'next/link'
import { appHref, href, type Locale } from '../content'
import type { Messages } from '../lib/messages'
import { Logo } from './Logo'
import { LocaleSwitch } from './LocaleSwitch'

type Props = { locale: Locale; messages: Messages }

export function Footer({ locale, messages }: Props) {
  const year = new Date().getFullYear()
  const f = messages.footer
  return (
    <footer className="site-footer">
      <div className="container footer-grid">
        <div className="footer-brand">
          <Link href={href(locale)} className="brand" aria-label="managie.ma">
            <Logo variant="dark" />
          </Link>
          <p className="footer-desc">{f.desc}</p>
          <p className="footer-location">{f.location}</p>
        </div>
        <div className="footer-col">
          <p className="footer-title">{f.productTitle}</p>
          <ul className="footer-links">
            <li>
              <Link href={href(locale, '/tools')}>{messages.nav.tools}</Link>
            </li>
            <li>
              <Link href={href(locale, '/pricing')}>{messages.nav.pricing}</Link>
            </li>
            <li>
              <Link href={href(locale) + '#how'}>{f.how}</Link>
            </li>
            <li>
              <Link href={appHref}>{f.demo}</Link>
            </li>
          </ul>
        </div>
        <div className="footer-col">
          <p className="footer-title">{f.companyTitle}</p>
          <ul className="footer-links">
            <li>
              <Link href={href(locale, '/about')}>{messages.nav.about}</Link>
            </li>
            <li>
              <Link href={href(locale, '/contact')}>{messages.nav.contact}</Link>
            </li>
          </ul>
        </div>
        <div className="footer-col">
          <p className="footer-title">{f.legalTitle}</p>
          <ul className="footer-links">
            <li>
              <Link href={href(locale, '/legal/privacy')}>{f.privacy}</Link>
            </li>
            <li>
              <Link href={href(locale, '/legal/terms')}>{f.terms}</Link>
            </li>
          </ul>
        </div>
        <div className="footer-col">
          <p className="footer-title">{f.contactTitle}</p>
          <ul className="footer-links">
            <li>
              <a href="mailto:contact@managie.ma">contact@managie.ma</a>
            </li>
            <li>
              <span className="footer-placeholder">{messages.common.whatsapp}</span>
            </li>
          </ul>
          <p className="footer-title footer-title-spaced">{f.socialLabel}</p>
          <ul className="footer-links">
            {f.social.map((label) => (
              <li key={label}>
                <span className="footer-placeholder">{label}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="container footer-bottom">
        <p>{f.copyright.replace('{year}', String(year))}</p>
        <LocaleSwitch
          locale={locale}
          label={f.language}
          className="footer-lang"
          linkClassName="footer-lang-link"
        />
      </div>
    </footer>
  )
}
