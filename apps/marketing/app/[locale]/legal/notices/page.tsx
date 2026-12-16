import type { Metadata } from 'next'
import { requireLocale } from '../../../../lib/locale'
import { getMessages } from '../../../../lib/messages'
import { buildMetadata } from '../../../../lib/seo'
import { LegalPage } from '../../../../components/PageParts'

type Props = { params: Promise<{ locale: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  return buildMetadata(requireLocale(locale), 'notices', '/legal/notices')
}

export default async function NoticesPage({ params }: Props) {
  const { locale: raw } = await params
  const locale = requireLocale(raw)
  return <LegalPage locale={locale} messages={getMessages(locale)} page="notices" />
}
