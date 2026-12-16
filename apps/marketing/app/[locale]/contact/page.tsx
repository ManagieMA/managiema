import type { Metadata } from 'next'
import { requireLocale } from '../../../lib/locale'
import { getMessages } from '../../../lib/messages'
import { buildMetadata } from '../../../lib/seo'
import { ContactForm } from '../../../components/ContactForm'
import { IconMail, IconMapPin, IconPhone } from '../../../components/Icons'
import { PageHero } from '../../../components/PageParts'

type Props = { params: Promise<{ locale: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  return buildMetadata(requireLocale(locale), 'contact', '/contact')
}

export default async function ContactPage({ params }: Props) {
  const { locale: raw } = await params
  const locale = requireLocale(raw)
  const messages = getMessages(locale)
  const copy = messages.contact

  return (
    <>
      <PageHero overline={copy.overline} title={copy.title} lead={copy.lead} />
      <section className="section section-mist">
        <div className="container contact-grid">
          <div className="contact-cards">
            <div className="contact-card">
              <span className="contact-card-icon" aria-hidden="true">
                <IconMail />
              </span>
              <div>
                <span className="contact-card-label">{copy.emailLabel}</span>
                <span className="contact-card-value">
                  <a href={`mailto:${messages.common.email}`}>{messages.common.email}</a>
                </span>
              </div>
            </div>
            {messages.common.whatsapp.trim().length > 0 ? (
              <div className="contact-card">
                <span className="contact-card-icon" aria-hidden="true">
                  <IconPhone />
                </span>
                <div>
                  <span className="contact-card-label">{copy.whatsappLabel}</span>
                  <span className="contact-card-value">{messages.common.whatsapp}</span>
                </div>
              </div>
            ) : null}
            <div className="contact-card">
              <span className="contact-card-icon" aria-hidden="true">
                <IconMapPin />
              </span>
              <div>
                <span className="contact-card-label">{copy.locationLabel}</span>
                <span className="contact-card-value">{copy.location}</span>
              </div>
            </div>
            {copy.hours.trim().length > 0 ? (
              <div className="contact-card">
                <span className="contact-card-icon" aria-hidden="true">
                  <IconPhone />
                </span>
                <div>
                  <span className="contact-card-label">{copy.hoursLabel}</span>
                  <span className="contact-card-value">{copy.hours}</span>
                </div>
              </div>
            ) : null}
          </div>
          <ContactForm locale={locale} messages={messages} />
        </div>
      </section>
    </>
  )
}
