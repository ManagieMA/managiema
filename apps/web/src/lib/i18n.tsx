import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { centimes } from '@managie/domain'
import {
  defaultLocale,
  direction,
  formatDate,
  formatDateTime,
  formatMessage,
  formatMoney,
  formatQuantity,
  locales,
  translate,
  unitLabel,
  type Locale,
  type StockUnit,
  type TranslationKey,
} from '@managie/i18n'

const STORAGE_KEY = 'managie.locale'

interface I18n {
  locale: Locale
  setLocale: (locale: Locale) => void
  dir: 'ltr' | 'rtl'
  t: (key: string, values?: Readonly<Record<string, string | number>>) => string
  money: (centimesValue: number) => string
  date: (value: string | Date | null | undefined) => string
  dateTime: (value: string | Date | null | undefined) => string
  qty: (quantityMilli: number, unit: string) => string
  unit: (unit: string) => string
  number: (value: number, fractionDigits?: number) => string
}

const UNITS: readonly StockUnit[] = ['piece', 'kg', 'litre', 'pack']

function normalizeUnit(unit: string): StockUnit {
  return (UNITS as readonly string[]).includes(unit) ? (unit as StockUnit) : 'piece'
}

function initialLocale(): Locale {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY)
    if (saved && (locales as readonly string[]).includes(saved)) return saved as Locale
    const nav = window.navigator.language.slice(0, 2).toLowerCase()
    if ((locales as readonly string[]).includes(nav)) return nav as Locale
  } catch {
    // storage unavailable
  }
  return defaultLocale
}

const I18nContext = createContext<I18n | null>(null)

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(initialLocale)

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next)
    try {
      window.localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // ignore storage errors
    }
  }, [])

  useEffect(() => {
    const root = document.documentElement
    root.lang = locale === 'ar' ? 'ar' : locale
    root.dir = direction(locale)
  }, [locale])

  const value = useMemo<I18n>(() => {
    const intl = locale === 'ar' ? 'ar-MA-u-nu-latn' : locale === 'en' ? 'en-MA' : 'fr-MA'
    const t: I18n['t'] = (key, values) =>
      values ? formatMessage(locale, key as TranslationKey, values) : translate(locale, key as TranslationKey)
    return {
      locale,
      setLocale,
      dir: direction(locale),
      t,
      money: (amount) => formatMoney(locale, centimes(Math.round(amount))),
      date: (input) => (input ? formatDate(locale, input) : '—'),
      dateTime: (input) => (input ? formatDateTime(locale, input) : '—'),
      qty: (quantityMilli, unit) => formatQuantity(locale, Math.round(quantityMilli), normalizeUnit(unit)),
      unit: (unit) => unitLabel(locale, normalizeUnit(unit)),
      number: (input, digits = 0) =>
        new Intl.NumberFormat(intl, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(input),
    }
  }, [locale, setLocale])

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n(): I18n {
  const ctx = useContext(I18nContext)
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider')
  return ctx
}
