import type { Metadata } from 'next'
import Link from 'next/link'
import { appHref, href, tools, toolIcons } from '../../content'
import { requireLocale } from '../../lib/locale'
import { getMessages } from '../../lib/messages'
import { buildMetadata, softwareJsonLd } from '../../lib/seo'
import { CtaBand, FaqList, SectionHeading, ToolCard } from '../../components/PageParts'
import { DashboardMockup } from '../../components/DashboardMockup'
import { IconArrow, IconCheck, toolIcon } from '../../components/Icons'
import { JsonLd } from '../../components/JsonLd'

type Props = { params: Promise<{ locale: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  return buildMetadata(requireLocale(locale), 'home')
}

export default async function HomePage({ params }: Props) {
  const { locale: raw } = await params
  const locale = requireLocale(raw)
  const messages = getMessages(locale)
  const home = messages.home

  return (
    <>
      <JsonLd data={softwareJsonLd(locale, messages.meta.home.description)} />
      <section className="hero">
        <div className="container hero-grid">
          <div className="hero-copy">
            <p className="eyebrow">{home.overline}</p>
            <h1>{home.title}</h1>
            <p className="lead">{home.lead}</p>
            <div className="hero-actions">
              <Link href={appHref} className="btn btn-primary">
                {home.ctaPrimary}
              </Link>
              <Link href={href(locale, '/tools')} className="btn btn-secondary">
                {home.ctaSecondary}
              </Link>
            </div>
            <ul className="trust-row" aria-label={messages.common.demoNote}>
              {home.trust.map((item) => (
                <li key={item} className="trust-item">
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <div className="hero-visual">
            <DashboardMockup locale={locale} messages={messages} />
          </div>
        </div>
      </section>

      <section className="section section-mist" id="tools">
        <div className="container">
          <SectionHeading
            overline={home.toolsOverline}
            title={home.toolsTitle}
            lead={home.toolsLead}
          />
          <div className="tools-grid">
            {tools.map((slug) => {
              const copy = messages.toolPages[slug]
              return (
                <ToolCard
                  key={slug}
                  locale={locale}
                  slug={slug}
                  name={copy.name}
                  tagline={copy.tagline}
                  learnMore={messages.common.learnMore}
                />
              )
            })}
          </div>
        </div>
      </section>

      <section className="section" id="how">
        <div className="container">
          <SectionHeading overline={home.howOverline} title={home.howTitle} lead={home.howLead} />
          <div className="steps-grid">
            {home.steps.map((step, index) => (
              <div key={step.title} className="step-card">
                <span className="step-num" aria-hidden="true">
                  {index + 1}
                </span>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="section section-mist">
        <div className="container feature-list">
          {home.deep.map((deep, index) => {
            const Icon = toolIcon(toolIcons[deep.tool])
            return (
              <div
                key={deep.title}
                className={index % 2 === 1 ? 'feature-row reverse' : 'feature-row'}
              >
                <div className="feature-copy">
                  <span className="card-icon" aria-hidden="true">
                    <Icon />
                  </span>
                  <p className="eyebrow">{deep.overline}</p>
                  <h2>{deep.title}</h2>
                  <p className="lead">{deep.lead}</p>
                  <ul className="check-list">
                    {deep.bullets.map((bullet) => (
                      <li key={bullet}>
                        <span className="check-icon" aria-hidden="true">
                          <IconCheck />
                        </span>
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                  <Link href={href(locale, `/tools/${deep.tool}`)} className="btn btn-secondary">
                    {deep.link}
                  </Link>
                </div>
                <div className="feature-visual">
                  <DashboardMockup
                    locale={locale}
                    messages={messages}
                    variant={deep.tool === 'sales' ? 'sales' : 'stock'}
                  />
                </div>
              </div>
            )
          })}
        </div>
      </section>

      <section className="section">
        <div className="container">
          <SectionHeading
            overline={home.pricingOverline}
            title={home.pricingTitle}
            lead={home.pricingLead}
            center
          />
          <div style={{ textAlign: 'center' }}>
            <Link href={href(locale, '/pricing')} className="btn btn-primary">
              {home.pricingLink}
              <IconArrow />
            </Link>
          </div>
        </div>
      </section>

      <section className="section section-mist" id="faq">
        <div className="container">
          <SectionHeading overline={home.faqOverline} title={home.faqTitle} center />
          <FaqList items={home.faq} />
        </div>
      </section>

      <CtaBand locale={locale} messages={messages} />
    </>
  )
}
