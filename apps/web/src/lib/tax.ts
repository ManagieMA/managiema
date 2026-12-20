import {
  defaultTaxRateId as defaultDomainTaxRateId,
  effectiveTaxRates,
  resolveTaxRate,
  type TaxRate,
} from '@managie/domain'
import type { Schemas } from '@managie/api-client'

type TaxRateRow = Schemas['TaxRateRow']

/** Adapt an API tax-rate row to the shared domain representation. */
export function toDomainTaxRate(row: TaxRateRow): TaxRate {
  return {
    id: row.id,
    label: row.label,
    rateBasisPoints: row.rate_bp,
    effectiveFrom: row.effective_from,
    ...(row.effective_to ? { effectiveTo: row.effective_to } : {}),
    exempt: row.exempt,
  }
}

/** Active configured rates for a date, one version per id (latest effective version). */
export function activeTaxRates(rates: readonly TaxRateRow[], date: string): TaxRate[] {
  return effectiveTaxRates(rates.map(toDomainTaxRate), date)
}

/** Effective basis points for a configured rate id on a date; 0 when none is active. */
export function activeTaxRateBasisPoints(
  rates: readonly TaxRateRow[],
  id: string,
  date: string,
): number {
  return resolveTaxRate(rates.map(toDomainTaxRate), id, date)?.rateBasisPoints ?? 0
}

/** Default configured rate id for a new product or line; undefined when none is eligible. */
export function defaultTaxRateId(
  rates: readonly TaxRateRow[],
  subjectToTva: boolean,
  date: string,
): string | undefined {
  return defaultDomainTaxRateId(rates.map(toDomainTaxRate), subjectToTva, date)
}
