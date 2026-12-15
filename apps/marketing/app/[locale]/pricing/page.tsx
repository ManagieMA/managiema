import type { Metadata } from 'next'
import Link from 'next/link'
import { href, planIds } from '../../../content'
import { requireLocale } from '../../../lib/locale'
import { getMessages } from '../../../lib/messages'
import { buildMetadata } from '../../../lib/seo'
import { FaqList, PageHero } from '../../../components/PageParts'
import { PricingCards } from '../../../components/PricingCards'

type Props = { params: Promise<{ locale: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  return buildMetadata(requireLocale(locale), 'pricing', '/pricing')
}

export default async function PricingPage({ params }: Props) {
  const { locale: raw } = await params
  const locale = requireLocale(raw)
  const messages = getMessages(locale)
  const copy = messages.pricing

  return (
    <>
      <PageHero overline={copy.overline} title={copy.title} lead={copy.lead} />
      <section className="section">
        <div className="container">
          <PricingCards locale={locale} messages={messages} />
        </div>
      </section>
      <section className="section section-mist">
        <div className="container">
          <h2>{copy.compareTitle}</h2>
          <div className="table-wrap" style={{ marginTop: 32 }}>
            <table className="compare-table">
              <thead>
                <tr>
                  <th scope="col">{copy.featureLabel}</th>
                  {planIds.map((id) => (
                    <th key={id} scope="col">
                      {messages.plans.items[id].name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {copy.compareRows.map((row) => (
                  <tr key={row.label}>
                    <th scope="row" className="row-label">
                      {row.label}
                    </th>
                    {row.values.map((value, index) => (
                      <td key={`${row.label}-${index}`}>{value}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="billing-note">{copy.compareNote}</p>
        </div>
      </section>
      <section className="section">
        <div className="container">
          <h2>{copy.notesTitle}</h2>
          <div style={{ marginTop: 32 }}>
            <FaqList items={copy.notes} />
          </div>
        </div>
      </section>
      <section className="cta-band">
        <div className="container cta-inner">
          <div>
            <h2>{copy.ctaTitle}</h2>
            <p>{copy.ctaText}</p>
          </div>
          <Link href={href(locale, '/contact')} className="btn btn-on-dark">
            {copy.ctaButton}
          </Link>
        </div>
      </section>
    </>
  )
}
