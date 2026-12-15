import type { Metadata } from 'next'
import Link from 'next/link'
import { href } from '../../../content'
import { requireLocale } from '../../../lib/locale'
import { getMessages } from '../../../lib/messages'
import { buildMetadata } from '../../../lib/seo'

type Props = { params: Promise<{ locale: string; rest: string[] }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  return buildMetadata(requireLocale(locale), 'notFound')
}

export default async function LocalizedNotFound({ params }: Props) {
  const { locale: raw } = await params
  const locale = requireLocale(raw)
  const messages = getMessages(locale)
  const copy = messages.notFound

  return (
    <section className="not-found">
      <div className="container not-found-grid">
        <div className="not-found-arch" aria-hidden="true">
          <span className="not-found-code">404</span>
        </div>
        <div>
          <p className="eyebrow">{copy.overline}</p>
          <h1>{copy.title}</h1>
          <p className="lead">{copy.text}</p>
          <div className="not-found-actions">
            <Link href={href(locale)} className="btn btn-primary">
              {copy.home}
            </Link>
            <Link href={href(locale, '/tools')} className="btn btn-secondary">
              {copy.tools}
            </Link>
          </div>
        </div>
      </div>
    </section>
  )
}
