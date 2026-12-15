import type { Metadata } from 'next'
import { tools } from '../../../content'
import { requireLocale } from '../../../lib/locale'
import { getMessages } from '../../../lib/messages'
import { buildMetadata } from '../../../lib/seo'
import { CtaBand, PageHero, ToolCard } from '../../../components/PageParts'

type Props = { params: Promise<{ locale: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  return buildMetadata(requireLocale(locale), 'tools', '/tools')
}

export default async function ToolsPage({ params }: Props) {
  const { locale: raw } = await params
  const locale = requireLocale(raw)
  const messages = getMessages(locale)
  const copy = messages.toolsIndex

  return (
    <>
      <PageHero overline={copy.overline} title={copy.title} lead={copy.lead} />
      <section className="section section-mist">
        <div className="container">
          <div className="tools-grid">
            {tools.map((slug) => {
              const tool = messages.toolPages[slug]
              return (
                <ToolCard
                  key={slug}
                  locale={locale}
                  slug={slug}
                  name={tool.name}
                  tagline={tool.tagline}
                  learnMore={messages.common.learnMore}
                />
              )
            })}
          </div>
          <p className="billing-note">{copy.note}</p>
        </div>
      </section>
      <CtaBand locale={locale} messages={messages} />
    </>
  )
}
