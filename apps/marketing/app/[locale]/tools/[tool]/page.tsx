import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { href, isToolSlug, tools, type ToolSlug } from '../../../../content'
import { requireLocale } from '../../../../lib/locale'
import { getMessages } from '../../../../lib/messages'
import { buildMetadata } from '../../../../lib/seo'
import { DashboardMockup } from '../../../../components/DashboardMockup'
import { IconCheck } from '../../../../components/Icons'
import { CtaBand, ToolCard } from '../../../../components/PageParts'

type Props = { params: Promise<{ locale: string; tool: string }> }

export function generateStaticParams() {
  return tools.map((tool) => ({ tool }))
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale: rawLocale, tool: rawTool } = await params
  const locale = requireLocale(rawLocale)
  if (!isToolSlug(rawTool)) notFound()
  const copy = getMessages(locale).toolPages[rawTool]
  return {
    ...buildMetadata(locale, 'tools', `/tools/${rawTool}`),
    title: `${copy.name} — managie.ma`,
    description: copy.lead,
  }
}

export default async function ToolPage({ params }: Props) {
  const { locale: rawLocale, tool: rawTool } = await params
  const locale = requireLocale(rawLocale)
  if (!isToolSlug(rawTool)) notFound()
  const tool: ToolSlug = rawTool
  const messages = getMessages(locale)
  const copy = messages.toolPages[tool]
  const related = tools.filter((slug) => slug !== tool)

  return (
    <>
      <section className="page-hero">
        <div className="container">
          <nav className="breadcrumb" aria-label={messages.nav.tools}>
            <Link href={href(locale)}>{messages.nav.home}</Link>
            <span className="breadcrumb-sep" aria-hidden="true">
              /
            </span>
            <Link href={href(locale, '/tools')}>{messages.nav.tools}</Link>
            <span className="breadcrumb-sep" aria-hidden="true">
              /
            </span>
            <span aria-current="page">{copy.name}</span>
          </nav>
          <p className="eyebrow">{copy.tagline}</p>
          <h1>{copy.name}</h1>
          <p className="lead">{copy.lead}</p>
        </div>
      </section>

      <section className="section">
        <div className="container detail-grid">
          <div>
            <div className="detail-block">
              <h2>{copy.whatTitle}</h2>
              <p className="prose">{copy.what}</p>
            </div>
            <div className="detail-block">
              <ul className="check-list">
                {copy.bullets.map((bullet) => (
                  <li key={bullet}>
                    <span className="check-icon" aria-hidden="true">
                      <IconCheck />
                    </span>
                    <span>{bullet}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="detail-block">
              <h2>{copy.howTitle}</h2>
              <div className="steps-grid">
                {copy.steps.map((step, index) => (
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
          </div>
          <div className="feature-visual">
            <DashboardMockup
              locale={locale}
              messages={messages}
              variant={tool === 'sales' || tool === 'customers' ? 'sales' : 'stock'}
            />
          </div>
        </div>
      </section>

      <section className="section section-mist">
        <div className="container">
          <div className="section-head-row">
            <h2>{copy.relatedTitle}</h2>
            <Link href={href(locale, '/tools')} className="btn btn-secondary">
              {messages.common.backToTools}
            </Link>
          </div>
          <div className="related-grid" style={{ marginTop: 32 }}>
            {related.map((slug) => {
              const relatedCopy = messages.toolPages[slug]
              return (
                <ToolCard
                  key={slug}
                  locale={locale}
                  slug={slug}
                  name={relatedCopy.name}
                  tagline={relatedCopy.tagline}
                  learnMore={messages.common.learnMore}
                />
              )
            })}
          </div>
        </div>
      </section>

      <CtaBand locale={locale} messages={messages} />
    </>
  )
}
