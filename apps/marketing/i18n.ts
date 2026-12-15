import { getRequestConfig } from 'next-intl/server'
import { isLocale } from './content'
import { getMessages } from './lib/messages'

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale
  const locale = requested && isLocale(requested) ? requested : 'fr'
  return {
    locale,
    messages: getMessages(locale) as unknown as Record<string, unknown>,
  }
})
