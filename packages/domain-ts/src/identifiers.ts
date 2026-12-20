import { err, ok, type Result } from './result'

export function normalizeIce(input: string): string {
  return input.replace(/[\s-]/g, '')
}

/** ICE is exactly 15 digits. Format only; it does not prove the number exists. */
export function isValidIce(input: string): boolean {
  return /^\d{15}$/.test(normalizeIce(input))
}

export function formatIce(input: string): Result<string, 'invalid_ice'> {
  const normalized = normalizeIce(input)
  if (!/^\d{15}$/.test(normalized)) return err('invalid_ice')
  return ok(normalized)
}

export type PhoneError = 'invalid_phone'

/** Parse Moroccan numbers to E.164. Accepts +212, 212 and national 0-prefixed forms. */
export function normalizeMoroccanPhone(input: string): Result<string, PhoneError> {
  const digits = input.replace(/[\s().-]/g, '')
  let national: string | undefined
  if (digits.startsWith('+212')) national = digits.slice(4)
  else if (digits.startsWith('212')) national = digits.slice(3)
  else if (digits.startsWith('0')) national = digits.slice(1)
  if (national === undefined || !/^[5-7]\d{8}$/.test(national)) return err('invalid_phone')
  return ok(`+212${national}`)
}

/** Display a Moroccan E.164 number in national format: "06 12 34 56 78". */
export function formatMoroccanPhone(e164: string): string {
  const match = /^\+212([5-7]\d{8})$/.exec(e164)
  if (match === null) return e164
  const national = `0${match[1] ?? ''}`
  return national.replace(/(\d{2})(?=\d)/g, '$1 ').trim()
}

export type DocumentType = 'devis' | 'commande' | 'bl' | 'facture' | 'avoir' | 'ticket'

/** Gapless document number: prefix + year + zero-padded 4-digit sequence. */
export function formatDocumentNumber(
  prefix: string,
  year: number,
  sequence: number,
): Result<string, 'invalid_prefix' | 'invalid_year' | 'invalid_sequence'> {
  if (!/^[A-Z][A-Z0-9]{0,9}$/.test(prefix)) return err('invalid_prefix')
  if (!Number.isInteger(year) || year < 2000 || year > 9999) return err('invalid_year')
  if (!Number.isInteger(sequence) || sequence < 1 || sequence > 99999999) {
    return err('invalid_sequence')
  }
  return ok(`${prefix}-${year}-${String(sequence).padStart(4, '0')}`)
}

export interface SequenceCounter {
  readonly year: number
  readonly lastNumber: number
}

/** Compute the next counter value in the current year. The database keeps it transactional. */
export function nextSequence(
  counter: SequenceCounter | undefined,
  year: number,
): { readonly counter: SequenceCounter; readonly number: number } {
  if (counter === undefined || counter.year !== year) {
    return { counter: { year, lastNumber: 1 }, number: 1 }
  }
  const number = counter.lastNumber + 1
  return { counter: { year, lastNumber: number }, number }
}

let localIdCounter = 0

/**
 * Client-side id for cart lines, held tickets and local records.
 * Uses crypto.randomUUID when available; otherwise timestamp + monotonic
 * counter + random suffix so rapid successive calls cannot collide.
 */
export function createClientId(): string {
  const cryptoApi = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto
  if (cryptoApi !== undefined && typeof cryptoApi.randomUUID === 'function') {
    return cryptoApi.randomUUID()
  }
  localIdCounter = (localIdCounter + 1) % 1_000_000_000
  const random = Math.floor(Math.random() * 0xffffffff).toString(36)
  return `local-${Date.now().toString(36)}-${localIdCounter.toString(36)}-${random}`
}
