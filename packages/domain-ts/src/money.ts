import { err, ok, type Result } from './result'

declare const centimesBrand: unique symbol

/** Integer number of Moroccan centimes. Never use floating point arithmetic on money. */
export type Centimes = number & { readonly [centimesBrand]: true }

export type MoneyError = 'not_an_integer' | 'out_of_range' | 'invalid_amount'

export function centimes(value: number): Centimes {
  if (!Number.isSafeInteger(value)) throw new RangeError('Money must be a safe integer.')
  return value as Centimes
}

export function tryCentimes(value: number): Result<Centimes, MoneyError> {
  if (!Number.isSafeInteger(value)) return err('not_an_integer')
  return ok(value as Centimes)
}

export function isCentimes(value: unknown): value is Centimes {
  return typeof value === 'number' && Number.isSafeInteger(value)
}

export function sumCentimes(values: readonly Centimes[]): Centimes {
  let total = 0n
  for (const value of values) total += BigInt(value)
  const result = Number(total)
  if (!Number.isSafeInteger(result)) throw new RangeError('Money sum is out of range.')
  return centimes(result)
}

export function absCentimes(value: Centimes): Centimes {
  return centimes(Math.abs(value))
}

export function negateCentimes(value: Centimes): Centimes {
  return centimes(-value)
}

/** Parse a user-entered decimal amount ("12 363,50", "12363.5") into centimes. */
export function parseAmountToCentimes(input: string): Result<Centimes, MoneyError> {
  const normalized = input.trim().replace(/[\s\u00a0\u202f]/g, '')
  const match = /^(-)?(\d{1,12})(?:[.,](\d{1,2}))?$/.exec(normalized)
  if (match === null) return err('invalid_amount')
  const sign = match[1] === '-' ? -1n : 1n
  const whole = match[2] ?? '0'
  const fraction = (match[3] ?? '').padEnd(2, '0')
  const value = sign * (BigInt(whole) * 100n + BigInt(fraction))
  if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < BigInt(Number.MIN_SAFE_INTEGER)) {
    return err('out_of_range')
  }
  return ok(centimes(Number(value)))
}

/** Round a rational number to the nearest integer, half away from zero. */
export function divideRoundHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) throw new RangeError('Denominator must be positive.')
  const negative = numerator < 0n
  const absolute = negative ? -numerator : numerator
  const quotient = absolute / denominator
  const remainder = absolute % denominator
  const rounded = remainder * 2n >= denominator ? quotient + 1n : quotient
  return negative ? -rounded : rounded
}

function groupDigits(digits: string, separator: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, separator)
}

export type MoneyLocale = 'fr' | 'ar' | 'en'

/**
 * Shared money formatter:
 * - fr: "12 363,00 DH"
 * - en: "MAD 12,363.00"
 * - ar: "12 363,00 د.م." with Western digits
 */
export function formatMoney(locale: MoneyLocale, amount: Centimes): string {
  const negative = amount < 0
  const absolute = Math.abs(Number(amount))
  const whole = Math.floor(absolute / 100)
  const fraction = String(absolute % 100).padStart(2, '0')
  const sign = negative ? '-' : ''
  if (locale === 'en') {
    return `${sign}MAD ${groupDigits(String(whole), ',')}.${fraction}`
  }
  if (locale === 'ar') {
    return `${sign}${groupDigits(String(whole), ' ')},${fraction} د.م.`
  }
  return `${sign}${groupDigits(String(whole), ' ')},${fraction} DH`
}

export function toCentimesNumber(value: Centimes): number {
  return Number(value)
}
