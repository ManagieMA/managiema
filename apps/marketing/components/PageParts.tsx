import Link from 'next/link'
import { appHref, href, localeInfo, toolIcons, type Locale, type ToolSlug } from '../content'
import type { Messages } from '../lib/messages'
import { IconArrow, toolIcon } from './Icons'

export function PageHero({
  overline,
  title,
  lead,
}: {
  readonly overline: string
  readonly title: string
  readonly lead: string
}) {
  return (
    <section className="page-hero">
      <div className="container">
        <p className="eyebrow">{overline}</p>
        <h1>{title}</h1>
        <p className="lead">{lead}</p>
      </div>
    </section>
  )
}

export function SectionHeading({
  overline,
  title,
  lead,
  center = false,
}: {
  readonly overline: string
  readonly title: string
  readonly lead?: string
  readonly center?: boolean
}) {
  return (
    <div className={`section-head${center ? ' section-head-center' : ''}`}>
      <p className="eyebrow">{overline}</p>
      <h2>{title}</h2>
      {lead ? <p className="lead">{lead}</p> : null}
    </div>
  )
}

export function ToolCard({
  locale,
  slug,
  name,
  tagline,
  learnMore,
}: {
  readonly locale: Locale
  readonly slug: ToolSlug
  readonly name: string
  readonly tagline: string
  readonly learnMore: string
}) {
  const Icon = toolIcon(toolIcons[slug])
  return (
    <Link href={href(locale, `/tools/${slug}`)} className="card card-link">
      <span className="card-icon" aria-hidden="true">
        <Icon />
      </span>
      <h3>{name}</h3>
      <p>{tagline}</p>
      <span className="card-cta">
        {learnMore}
        <IconArrow />
      </span>
    </Link>
  )
}

export function FaqList({ items }: { readonly items: readonly { q: string; a: string }[] }) {
  return (
    <div className="faq-list">
      {items.map((item) => (
        <details key={item.q} className="faq-item">
          <summary>{item.q}</summary>
          <p className="faq-answer">{item.a}</p>
        </details>
      ))}
    </div>
  )
}

export function CtaBand({
  locale,
  messages,
}: {
  readonly locale: Locale
  readonly messages: Messages
}) {
  const c = messages.home
  return (
    <section className="cta-band" lang={localeInfo[locale].lang} dir={localeInfo[locale].dir}>
      <div className="container cta-inner">
        <div>
          <h2>{c.ctaTitle}</h2>
          <p>{c.ctaText}</p>
        </div>
        <div className="cta-actions">
          <Link href={appHref} className="btn btn-on-dark">
            {c.ctaButton}
          </Link>
          <p className="cta-contact">
            {c.ctaContact} <a href={`mailto:${messages.common.email}`}>{messages.common.email}</a>
          </p>
        </div>
      </div>
    </section>
  )
}

export function LegalPage({
  locale,
  messages,
  page,
}: {
  readonly locale: Locale
  readonly messages: Messages
  readonly page: 'privacy' | 'terms' | 'notices'
}) {
  const copy = messages.legal[page]
  return (
    <>
      <PageHero overline={copy.overline} title={copy.title} lead={copy.intro} />
      <section className="section">
        <div className="container legal-content">
          {copy.sections.map((section) => (
            <div key={section.title} className="legal-section">
              <h2>{section.title}</h2>
              <p>{section.body}</p>
            </div>
          ))}
        </div>
      </section>
      <CtaBand locale={locale} messages={messages} />
    </>
  )
}
