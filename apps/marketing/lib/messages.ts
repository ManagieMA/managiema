import ar from '../messages/ar'
import en from '../messages/en'
import fr from '../messages/fr'
import { isLocale, type Locale } from '../content'

export type Messages = typeof fr
export type { Locale }

const messages: Record<Locale, Messages> = { fr, en, ar }

export function getMessages(locale: string): Messages {
  return messages[isLocale(locale) ? locale : 'fr']
}

export function getMessage(locale: Locale): Messages {
  return messages[locale]
}
