import { centimes, divideRoundHalfUp, sumCentimes, type Centimes } from './money'

/** Tax rate stored as basis points: 2000 = 20.00%, 700 = 7.00%, 0 = exempt. */
export interface TaxRate {
  readonly id: string
  readonly label: string
  readonly rateBasisPoints: number
  /** ISO date (YYYY-MM-DD), inclusive. */
  readonly effectiveFrom: string
  /** ISO date (YYYY-MM-DD), exclusive. Omit for an open-ended rate. */
  readonly effectiveTo?: string
  readonly exempt?: boolean
}

export type TaxMode = 'ttc' | 'ht' | 'exempt'

export interface DocumentLineInput {
  readonly id: string
  readonly unitPrice: Centimes
  /** Quantity in thousandths of a unit: 1000 = one unit, 3500 = 3.5 kg. */
  readonly quantityMilli: number
  readonly taxRateBasisPoints: number
  readonly taxMode: TaxMode
}

export interface ComputedLine {
  readonly id: string
  readonly net: Centimes
  readonly tax: Centimes
  readonly gross: Centimes
  readonly taxRateBasisPoints: number
}

export interface DocumentTotals {
  readonly lines: readonly ComputedLine[]
  readonly netByRate: Readonly<Record<string, Centimes>>
  readonly taxByRate: Readonly<Record<string, Centimes>>
  readonly totalNet: Centimes
  readonly totalTax: Centimes
  readonly totalGross: Centimes
}

export function validateTaxRate(rate: TaxRate): boolean {
  if (
    !Number.isInteger(rate.rateBasisPoints) ||
    rate.rateBasisPoints < 0 ||
    rate.rateBasisPoints > 10000
  ) {
    return false
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(rate.effectiveFrom)) return false
  if (rate.effectiveTo !== undefined) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rate.effectiveTo)) return false
    if (rate.effectiveTo <= rate.effectiveFrom) return false
  }
  return rate.id.length > 0 && rate.label.length > 0
}

function isEffectiveOn(rate: TaxRate, documentDate: string): boolean {
  return (
    rate.effectiveFrom <= documentDate &&
    (rate.effectiveTo === undefined || documentDate < rate.effectiveTo)
  )
}

/** Resolve the configured rate for a document date. Rates are data, never hardcoded. */
export function resolveTaxRate(
  rates: readonly TaxRate[],
  id: string,
  documentDate: string,
): TaxRate | undefined {
  let resolved: TaxRate | undefined
  for (const rate of rates) {
    if (rate.id !== id || !isEffectiveOn(rate, documentDate)) continue
    // Versions of the same id may overlap; the most recent effective version wins.
    if (resolved === undefined || rate.effectiveFrom >= resolved.effectiveFrom) resolved = rate
  }
  return resolved
}

/** One currently effective version per rate id on a document date. */
export function effectiveTaxRates(
  rates: readonly TaxRate[],
  documentDate: string,
): TaxRate[] {
  const byId = new Map<string, TaxRate>()
  for (const rate of rates) {
    if (!isEffectiveOn(rate, documentDate)) continue
    const current = byId.get(rate.id)
    if (current === undefined || rate.effectiveFrom >= current.effectiveFrom) {
      byId.set(rate.id, rate)
    }
  }
  return [...byId.values()]
}

/**
 * Pick the default configured tax rate id for a new product/line on a date.
 * TVA-subject businesses use the highest active non-exempt rate; non-TVA
 * businesses use an active exempt/zero rate. Never falls back to a hardcoded id.
 */
export function defaultTaxRateId(
  rates: readonly TaxRate[],
  subjectToTva: boolean,
  documentDate: string,
): string | undefined {
  const active = effectiveTaxRates(rates, documentDate)
  if (!subjectToTva) {
    const exempt = active
      .filter((rate) => rate.exempt === true || rate.rateBasisPoints === 0)
      .sort(
        (a, b) =>
          Number(b.exempt === true) - Number(a.exempt === true) ||
          b.effectiveFrom.localeCompare(a.effectiveFrom) ||
          a.id.localeCompare(b.id),
      )
    return exempt[0]?.id
  }
  const taxable = active
    .filter((rate) => rate.exempt !== true && rate.rateBasisPoints > 0)
    .sort(
      (a, b) =>
        b.rateBasisPoints - a.rateBasisPoints ||
        b.effectiveFrom.localeCompare(a.effectiveFrom) ||
        a.id.localeCompare(b.id),
    )
  return taxable[0]?.id
}

export function computeLine(input: DocumentLineInput): ComputedLine {
  if (!Number.isInteger(input.quantityMilli)) throw new RangeError('Quantity must be an integer.')
  if (!Number.isInteger(input.taxRateBasisPoints) || input.taxRateBasisPoints < 0) {
    throw new RangeError('Tax rate must be non-negative basis points.')
  }
  // unitPrice * quantityMilli / 1000, computed without floats:
  const lineAmount = Number(
    divideRoundHalfUp(BigInt(input.unitPrice) * BigInt(input.quantityMilli), 1000n),
  )
  const roundedLine = centimes(lineAmount)
  if (input.taxMode === 'exempt' || input.taxRateBasisPoints === 0) {
    return {
      id: input.id,
      net: roundedLine,
      tax: centimes(0),
      gross: roundedLine,
      taxRateBasisPoints: 0,
    }
  }
  if (input.taxMode === 'ttc') {
    const divisor = 10000n + BigInt(input.taxRateBasisPoints)
    const net = centimes(Number(divideRoundHalfUp(BigInt(roundedLine) * 10000n, divisor)))
    const tax = centimes(Number(BigInt(roundedLine) - BigInt(net)))
    return {
      id: input.id,
      net,
      tax,
      gross: roundedLine,
      taxRateBasisPoints: input.taxRateBasisPoints,
    }
  }
  const tax = centimes(
    Number(divideRoundHalfUp(BigInt(roundedLine) * BigInt(input.taxRateBasisPoints), 10000n)),
  )
  const gross = centimes(Number(BigInt(roundedLine) + BigInt(tax)))
  return {
    id: input.id,
    net: roundedLine,
    tax,
    gross,
    taxRateBasisPoints: input.taxRateBasisPoints,
  }
}

export function computeDocument(lines: readonly DocumentLineInput[]): DocumentTotals {
  const computed = lines.map((line) => computeLine(line))
  const netByRate: Record<string, Centimes> = {}
  const taxByRate: Record<string, Centimes> = {}
  for (const line of computed) {
    const key = String(line.taxRateBasisPoints)
    netByRate[key] = sumCentimes([netByRate[key] ?? centimes(0), line.net])
    taxByRate[key] = sumCentimes([taxByRate[key] ?? centimes(0), line.tax])
  }
  return {
    lines: computed,
    netByRate,
    taxByRate,
    totalNet: sumCentimes(computed.map((line) => line.net)),
    totalTax: sumCentimes(computed.map((line) => line.tax)),
    totalGross: sumCentimes(computed.map((line) => line.gross)),
  }
}
