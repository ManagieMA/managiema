import { describe, expect, it } from 'vitest'
import ar from '../src/locales/ar.json'
import en from '../src/locales/en.json'
import fr from '../src/locales/fr.json'
import { formatDate, formatMoney, locales, translate } from '../src/index'

type Dictionary = Record<string, unknown>

const dictionaries: Record<'fr' | 'ar' | 'en', Dictionary> = { fr, ar, en }

function flattenKeys(source: Dictionary, prefix = ''): string[] {
  return Object.entries(source).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key
    return typeof value === 'object' && value !== null
      ? flattenKeys(value as Dictionary, path)
      : [path]
  })
}

describe('i18n dictionaries', () => {
  it('keeps every key in every locale', () => {
    const expected = flattenKeys(fr).sort()
    for (const locale of locales) {
      const dictionary = dictionaries[locale]
      expect(flattenKeys(dictionary).sort()).toEqual(expected)
    }
  })

  it('translates a key and falls back to French', () => {
    expect(translate('en', 'nav.overview')).toBe('Overview')
    expect(translate('ar', 'nav.overview')).toBe('نظرة عامة')
    expect(translate('fr', 'common.retry')).toBe('Réessayer')
  })

  it('formats money in MAD with locale-appropriate digits', () => {
    expect(formatMoney('fr', 299)).toContain('299')
    expect(formatMoney('en', 299)).toContain('299')
    expect(formatMoney('ar', 299)).toMatch(/[0-9]/)
  })

  it('formats dates for each locale', () => {
    const date = new Date('2026-12-15T12:00:00.000Z')
    for (const locale of locales) {
      expect(formatDate(locale, date).length).toBeGreaterThan(0)
    }
  })
})
