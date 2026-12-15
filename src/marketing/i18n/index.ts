import type { Locale } from '../content'
import ar from './ar'
import en from './en'
import fr from './fr'

export type Messages = typeof fr
export type { FaqItem, LegalCopy, PlanCopy, Step, ToolCopy } from './fr'

const dictionaries: Record<Locale, Messages> = { fr, ar, en }

export function getMessages(locale: Locale): Messages {
  return dictionaries[locale]
}
