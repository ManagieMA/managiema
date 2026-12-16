import {
  casablancaDateKey,
  formatCasablancaDate,
  formatCasablancaDateTime,
  formatMoney as formatDomainMoney,
  type Centimes,
} from '@managie/domain'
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
  en: { label: 'English', dir: 'ltr', intl: 'en-MA' },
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

export function formatMessage(
  locale: Locale,
  key: TranslationKey,
  values: Readonly<Record<string, string | number>>,
): string {
  let message = translate(locale, key)
  for (const [name, value] of Object.entries(values)) {
    message = message.replaceAll(`{${name}}`, String(value))
  }
  return message
}

export function direction(locale: Locale): 'ltr' | 'rtl' {
  return localeInfo[locale].dir
}

export function formatMoney(locale: Locale, amount: Centimes): string {
  return formatDomainMoney(locale, amount)
}

export function formatDate(_locale: Locale, date: Date | string): string {
  return formatCasablancaDate(date)
}

export function formatDateTime(_locale: Locale, date: Date | string): string {
  return formatCasablancaDateTime(date)
}

export function dateKey(date: Date | string): string {
  return casablancaDateKey(date)
}

export type StockUnit = 'piece' | 'kg' | 'litre' | 'pack'

type PluralCategory = 'zero' | 'one' | 'two' | 'few' | 'many' | 'other'

const unitLabels: Record<
  Locale,
  Record<StockUnit, Partial<Record<PluralCategory, string>> & { readonly other: string }>
> = {
  fr: {
    piece: { one: 'unité', other: 'unités' },
    kg: { one: 'kg', other: 'kg' },
    litre: { one: 'L', other: 'L' },
    pack: { one: 'pack', other: 'packs' },
  },
  en: {
    piece: { one: 'unit', other: 'units' },
    kg: { one: 'kg', other: 'kg' },
    litre: { one: 'L', other: 'L' },
    pack: { one: 'pack', other: 'packs' },
  },
  ar: {
    piece: { zero: 'قطعة', one: 'قطعة واحدة', two: 'قطعتان', few: 'قطع', other: 'قطعة' },
    kg: { other: 'كغ' },
    litre: { other: 'لتر' },
    pack: { zero: 'عبوة', one: 'عبوة واحدة', two: 'عبوتان', few: 'عبوات', other: 'عبوة' },
  },
}

/** Hermes on some devices ships without Intl.PluralRules, so resolve the category directly. */
function pluralCategory(locale: Locale, value: number): PluralCategory {
  const absolute = Math.abs(value)
  if (locale === 'ar') {
    if (absolute === 0) return 'zero'
    if (absolute === 1) return 'one'
    if (absolute === 2) return 'two'
    const mod100 = absolute % 100
    if (mod100 >= 3 && mod100 <= 10) return 'few'
    if (mod100 >= 11 && mod100 <= 99) return 'many'
    return 'other'
  }
  if (locale === 'fr') return absolute < 2 ? 'one' : 'other'
  return absolute === 1 ? 'one' : 'other'
}

function formatQuantityNumber(locale: Locale, value: number): string {
  try {
    if (typeof Intl !== 'undefined' && typeof Intl.NumberFormat === 'function') {
      return new Intl.NumberFormat(localeInfo[locale].intl, {
        maximumFractionDigits: 3,
      }).format(value)
    }
  } catch {
    // Fall through to the manual formatter below.
  }
  const fixed = Number.isInteger(value)
    ? String(value)
    : value.toFixed(3).replace(/0+$/, '').replace(/\.$/, '')
  return locale === 'en' ? fixed : fixed.replace('.', ',')
}

export function formatQuantity(locale: Locale, quantityMilli: number, unit: StockUnit): string {
  const value = quantityMilli / 1000
  const category = pluralCategory(locale, value)
  const labels = unitLabels[locale][unit]
  const label = labels[category] ?? labels.other
  return `${formatQuantityNumber(locale, value)} ${label}`
}

export function unitLabel(locale: Locale, unit: StockUnit): string {
  return unitLabels[locale][unit].other
}
