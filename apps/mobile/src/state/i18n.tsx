import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { centimes } from '@managie/domain'
import { Platform } from 'react-native'
import {
  defaultLocale,
  direction,
  formatDate,
  formatDateTime,
  formatMessage,
  formatMoney,
  formatQuantity,
  localeInfo,
  translate,
  unitLabel,
  type Locale,
  type StockUnit,
  type TranslationKey,
} from '@managie/i18n'

const STORAGE_KEY = 'managie.mobile.locale'
export const supportedLocales: readonly Locale[] = ['fr', 'ar', 'en']

type Values = Readonly<Record<string, string | number>>
export type Translate = (key: TranslationKey, values?: Values) => string

interface I18nApi {
  locale: Locale
  setLocale: (locale: Locale) => void
  dir: 'ltr' | 'rtl'
  isRtl: boolean
  t: Translate
  money: (centimesValue: number) => string
  date: (value: string | Date | null | undefined) => string
  dateTime: (value: string | Date | null | undefined) => string
  qty: (quantityMilli: number, unit: string) => string
  unit: (unit: string) => string
  number: (value: number, fractionDigits?: number) => string
  localeLabel: string
}

const UNITS: readonly StockUnit[] = ['piece', 'kg', 'litre', 'pack']

function normalizeUnit(unit: string): StockUnit {
  return (UNITS as readonly string[]).includes(unit) ? (unit as StockUnit) : 'piece'
}

function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (supportedLocales as readonly string[]).includes(value)
}

const I18nContext = createContext<I18nApi | null>(null)

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(defaultLocale)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    void (async () => {
      try {
        const stored = await AsyncStorage.getItem(STORAGE_KEY)
        if (isLocale(stored)) setLocaleState(stored)
      } catch {
        // French remains the default.
      } finally {
        setReady(true)
      }
    })()
  }, [])

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next)
    void AsyncStorage.setItem(STORAGE_KEY, next).catch(() => undefined)
  }, [])

  const dir = direction(locale)
  const isRtl = dir === 'rtl'

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.documentElement.lang = locale
      document.documentElement.dir = dir
    }
  }, [dir, locale])

  const value = useMemo<I18nApi>(() => {
    const intl = localeInfo[locale].intl
    const t: Translate = (key, values) => (values ? formatMessage(locale, key, values) : translate(locale, key))
    return {
      locale,
      setLocale,
      dir,
      isRtl,
      t,
      money: (amount) => formatMoney(locale, centimes(Math.round(amount))),
      date: (input) => (input ? formatDate(locale, input) : '—'),
      dateTime: (input) => (input ? formatDateTime(locale, input) : '—'),
      qty: (quantityMilli, unit) => formatQuantity(locale, Math.round(quantityMilli), normalizeUnit(unit)),
      unit: (unit) => unitLabel(locale, normalizeUnit(unit)),
      number: (input, digits = 0) => new Intl.NumberFormat(intl, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(input),
      localeLabel: localeInfo[locale].label,
    }
  }, [dir, isRtl, locale, setLocale])

  if (!ready) return null
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n(): I18nApi {
  const ctx = useContext(I18nContext)
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider')
  return ctx
}
