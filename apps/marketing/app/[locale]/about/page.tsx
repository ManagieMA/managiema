import type { Metadata } from 'next'
import { requireLocale } from '../../../lib/locale'
import { getMessages } from '../../../lib/messages'
import { buildMetadata } from '../../../lib/seo'
import { CtaBand, PageHero } from '../../../components/PageParts'

type Props = { params: Promise<{ locale: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  return buildMetadata(requireLocale(locale), 'about', '/about')
}

export default async function AboutPage({ params }: Props) {
  const { locale: raw } = await params
  const locale = requireLocale(raw)
  const messages = getMessages(locale)
  const copy = messages.about

  return (
    <>
      <PageHero overline={copy.overline} title={copy.title} lead={copy.lead} />
      <section className="section">
        <div className="container detail-grid">
          <div>
            <h2>{copy.whatTitle}</h2>
            <p className="prose">{copy.what}</p>
          </div>
          <div>
            <h2>{copy.principlesTitle}</h2>
            <div className="stack" style={{ gap: 16, marginTop: 24 }}>
              {copy.principles.map((principle) => (
                <div key={principle.title} className="info-item">
                  <h3>{principle.title}</h3>
                  <p className="muted" style={{ marginTop: 8 }}>
                    {principle.text}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
      <section className="section section-mist">
        <div className="container">
          <h2>{copy.infoTitle}</h2>
          <div className="info-grid">
            {copy.info
              .filter((item) => item.value.trim().length > 0)
              .map((item) => (
                <div key={item.label} className="info-item">
                  <span className="info-label">{item.label}</span>
                  <span className="info-value">{item.value}</span>
                </div>
              ))}
          </div>
        </div>
      </section>
      <CtaBand locale={locale} messages={messages} />
    </>
  )
}
