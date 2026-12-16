import AsyncStorage from '@react-native-async-storage/async-storage'
import {
  defaultLocale,
  localeInfo,
  type Locale,
  type TranslationKey,
  translate,
} from '@managie/i18n'
import { Platform } from 'react-native'
import { create } from 'zustand'

const LOCALE_KEY = 'managie.locale'

function applyLocaleToDocument(locale: Locale): void {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return
  document.documentElement.lang = locale
  document.documentElement.dir = localeInfo[locale].dir
}

interface LocaleState {
  readonly locale: Locale
  readonly ready: boolean
  initialize: () => Promise<void>
  setLocale: (locale: Locale) => void
  t: (key: TranslationKey) => string
}

function isLocale(value: string): value is Locale {
  return value === 'fr' || value === 'ar' || value === 'en'
}

export const useLocale = create<LocaleState>((set, get) => ({
  locale: defaultLocale,
  ready: false,

  initialize: async () => {
    if (get().ready) return
    try {
      const stored = await AsyncStorage.getItem(LOCALE_KEY)
      if (stored !== null && isLocale(stored)) {
        set({ locale: stored })
        applyLocaleToDocument(stored)
      } else {
        applyLocaleToDocument(defaultLocale)
      }
    } catch {
      // Storage can be unavailable in private browsing; French remains the default.
      applyLocaleToDocument(defaultLocale)
    }
    set({ ready: true })
  },

  setLocale: (locale) => {
    set({ locale })
    applyLocaleToDocument(locale)
    void AsyncStorage.setItem(LOCALE_KEY, locale).catch(() => undefined)
  },

  t: (key) => translate(get().locale, key),
}))
