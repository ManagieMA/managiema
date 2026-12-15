import { notFound } from 'next/navigation'
import { isLocale, type Locale } from '../content'

/** Narrows a route parameter to a supported locale or renders the localized 404. */
export function requireLocale(value: string): Locale {
  if (!isLocale(value)) notFound()
  return value
}
