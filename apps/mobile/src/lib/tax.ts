import {
  defaultTaxRateId as defaultDomainTaxRateId,
  effectiveTaxRates,
  resolveTaxRate,
  type TaxRate,
} from '@managie/domain'
import type { Schemas } from '@managie/api-client'

type TaxRateRow = Schemas['TaxRateRow']

function toDomainTaxRate(row: TaxRateRow): TaxRate {
  return {
    id: row.id,
    label: row.label,
    rateBasisPoints: row.rate_bp,
    effectiveFrom: row.effective_from,
    ...(row.effective_to ? { effectiveTo: row.effective_to } : {}),
    exempt: row.exempt,
  }
}

export function activeTaxRates(rates: readonly TaxRateRow[], date: string): TaxRate[] {
  return effectiveTaxRates(rates.map(toDomainTaxRate), date)
}

export function activeTaxRateBasisPoints(
  rates: readonly TaxRateRow[],
  id: string,
  date: string,
): number {
  return resolveTaxRate(rates.map(toDomainTaxRate), id, date)?.rateBasisPoints ?? 0
}

export function defaultTaxRateId(
  rates: readonly TaxRateRow[],
  subjectToTva: boolean,
  date: string,
): string | undefined {
  return defaultDomainTaxRateId(rates.map(toDomainTaxRate), subjectToTva, date)
}
