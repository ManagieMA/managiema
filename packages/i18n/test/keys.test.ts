import { describe, expect, it } from 'vitest'
import { centimes } from '@managie/domain'
import ar from '../src/locales/ar.json'
import en from '../src/locales/en.json'
import fr from '../src/locales/fr.json'
import {
  formatDate,
  formatMessage,
  formatMoney,
  formatQuantity,
  locales,
  translate,
} from '../src/index'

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
    expect(translate('en', 'nav.overview')).toBe('Home')
    expect(translate('ar', 'nav.overview')).toBe('نظرة عامة')
    expect(translate('fr', 'common.retry')).toBe('Réessayer')
  })

  it('formats money in MAD with locale-appropriate digits', () => {
    expect(formatMoney('fr', centimes(29900))).toBe('299,00 DH')
    expect(formatMoney('en', centimes(29900))).toBe('MAD 299.00')
    expect(formatMoney('ar', centimes(29900))).toMatch(/[0-9]/)
  })

  it('formats counts with ICU plurals (French 0 and 1 are singular)', () => {
    expect(formatQuantity('fr', 312_000, 'piece')).toBe('312 unités')
    expect(formatQuantity('fr', 1_000, 'piece')).toBe('1 unité')
    expect(formatQuantity('fr', 0, 'piece')).toBe('0 unité')
    expect(formatQuantity('en', 312_000, 'piece')).toBe('312 units')
    expect(formatQuantity('ar', 312_000, 'piece')).toContain('قطعة')
    expect(formatMessage('fr', 'onboarding.stepOf', { current: 1, total: 3 })).toBe('Étape 1 sur 3')
  })

  it('formats dates for each locale', () => {
    const date = new Date('2026-12-15T12:00:00.000Z')
    for (const locale of locales) {
      expect(formatDate(locale, date)).toMatch(/^\d{2}\/\d{2}\/\d{4}$/)
    }
  })
})
