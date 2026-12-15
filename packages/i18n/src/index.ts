import ar from './locales/ar.json'
import en from './locales/en.json'
import fr from './locales/fr.json'

export const locales = ['fr', 'ar', 'en'] as const
export type Locale = (typeof locales)[number]

export const defaultLocale: Locale = 'fr'

export const localeInfo: Record<
  Locale,
  { readonly label: string; readonly dir: 'ltr' | 'rtl'; readonly intl: string }
> = {
  fr: { label: 'Français', dir: 'ltr', intl: 'fr-MA' },
  ar: { label: 'العربية', dir: 'rtl', intl: 'ar-MA-u-nu-latn' },
  en: { label: 'English', dir: 'ltr', intl: 'en' },
}

type JsonValue = string | { readonly [key: string]: JsonValue }

type DotPaths<Value, Prefix extends string = ''> = Value extends string
  ? Prefix
  : {
      [Key in keyof Value & string]: DotPaths<
        Value[Key],
        Prefix extends '' ? Key : `${Prefix}.${Key}`
      >
    }[keyof Value & string]

export type TranslationKey = DotPaths<typeof fr>

const dictionaries: Record<Locale, JsonValue> = { fr, ar, en }

function lookup(source: JsonValue, path: string): string | undefined {
  let current: JsonValue = source
  for (const segment of path.split('.')) {
    if (typeof current === 'string') return undefined
    const next = current[segment]
    if (next === undefined) return undefined
    current = next
  }
  return typeof current === 'string' ? current : undefined
}

export function translate(locale: Locale, key: TranslationKey): string {
  return lookup(dictionaries[locale], key) ?? lookup(dictionaries[defaultLocale], key) ?? key
}

export function direction(locale: Locale): 'ltr' | 'rtl' {
  return localeInfo[locale].dir
}

export function formatMoney(locale: Locale, amount: number): string {
  return new Intl.NumberFormat(localeInfo[locale].intl, {
    style: 'currency',
    currency: 'MAD',
    maximumFractionDigits: 2,
  }).format(amount)
}

export function formatDate(locale: Locale, date: Date): string {
  return new Intl.DateTimeFormat(localeInfo[locale].intl, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date)
}

/** Matches the existing dashboard: whole dirhams, LTR-isolated for RTL safety. */
export function formatMadAmount(amount: number): string {
  const formatted = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 })
    .format(amount)
    .replace(/[\u202F\u00A0]/g, ' ')
  return `\u2066${formatted} DH\u2069`
}

export function formatWhen(locale: Locale, text: string): string {
  if (text.startsWith("Aujourd'hui")) return `${translate(locale, 'time.today')}${text.slice(11)}`
  if (text.startsWith('Hier')) return `${translate(locale, 'time.yesterday')}${text.slice(4)}`
  return text
}

const categoryKeys = {
  Épicerie: 'category.grocery',
  Boissons: 'category.drinks',
  Frais: 'category.fresh',
  Entretien: 'category.cleaning',
} satisfies Record<string, TranslationKey>

export function categoryLabel(locale: Locale, name: string): string {
  if (!Object.hasOwn(categoryKeys, name)) return name
  return translate(locale, categoryKeys[name as keyof typeof categoryKeys])
}
