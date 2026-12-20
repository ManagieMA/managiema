import { describe, expect, it } from 'vitest'
import type { Schemas } from '@managie/api-client'
import { activeTaxRateBasisPoints, activeTaxRates, defaultTaxRateId } from '@/lib/tax'

type TaxRateRow = Schemas['TaxRateRow']

const row = (overrides: Partial<TaxRateRow> & Pick<TaxRateRow, 'id' | 'rate_bp' | 'effective_from'>): TaxRateRow => ({
  business_id: 'biz-1',
  label: overrides.id,
  effective_to: null,
  exempt: overrides.rate_bp === 0,
  ...overrides,
})

const seeded: TaxRateRow[] = [
  row({ id: 'tva20', label: 'TVA 20 %', rate_bp: 2000, effective_from: '2000-01-01' }),
  row({ id: 'tva14', label: 'TVA 14 %', rate_bp: 1400, effective_from: '2000-01-01' }),
  row({ id: 'exempt', label: 'Exonéré', rate_bp: 0, effective_from: '2000-01-01', exempt: true }),
]

describe('configured tax rate selection', () => {
  it('picks the highest active non-exempt rate for TVA-subject businesses', () => {
    expect(defaultTaxRateId(seeded, true, '2026-12-20')).toBe('tva20')
  })

  it('picks the active exempt rate for non-TVA businesses', () => {
    expect(defaultTaxRateId(seeded, false, '2026-12-20')).toBe('exempt')
  })

  it('respects effective dates and newer versions of the same id', () => {
    const rates: TaxRateRow[] = [
      row({ id: 'tva20', label: 'TVA 20 %', rate_bp: 2000, effective_from: '2000-01-01', effective_to: '2026-01-01' }),
      row({ id: 'tva20', label: 'TVA 21 %', rate_bp: 2100, effective_from: '2026-01-01', effective_to: null }),
      row({ id: 'tva14', label: 'TVA 14 %', rate_bp: 1400, effective_from: '2000-01-01', effective_to: null }),
    ]
    expect(defaultTaxRateId(rates, true, '2025-12-31')).toBe('tva20')
    expect(activeTaxRateBasisPoints(rates, 'tva20', '2025-12-31')).toBe(2000)
    expect(activeTaxRateBasisPoints(rates, 'tva20', '2026-01-01')).toBe(2100)
    const active = activeTaxRates(rates, '2026-02-01')
    expect(active).toHaveLength(2)
    expect(active.find((rate) => rate.id === 'tva20')?.label).toBe('TVA 21 %')
  })

  it('does not fall back to an inactive or hardcoded rate', () => {
    const expired = [
      row({ id: 'tva20', rate_bp: 2000, effective_from: '2000-01-01', effective_to: '2020-01-01' }),
    ]
    expect(defaultTaxRateId(expired, true, '2026-12-20')).toBeUndefined()
    expect(defaultTaxRateId(expired, false, '2026-12-20')).toBeUndefined()
    expect(defaultTaxRateId([], true, '2026-12-20')).toBeUndefined()
    expect(activeTaxRateBasisPoints(expired, 'tva20', '2026-12-20')).toBe(0)
  })

  it('never applies a taxable rate to a non-TVA business when only taxable rates exist', () => {
    expect(defaultTaxRateId([seeded[0]!], false, '2026-12-20')).toBeUndefined()
  })
})
