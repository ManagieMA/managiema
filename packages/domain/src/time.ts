export const BUSINESS_TIME_ZONE = 'Africa/Casablanca'

export interface CasablancaParts {
  readonly year: number
  readonly month: number
  readonly day: number
  readonly hour: number
  readonly minute: number
  readonly second: number
}

const partsFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: BUSINESS_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

export function casablancaParts(date: Date): CasablancaParts {
  const parts = partsFormatter.formatToParts(date)
  const get = (type: Intl.DateTimeFormatPartTypes): number => {
    const found = parts.find((part) => part.type === type)
    return found === undefined ? 0 : Number(found.value)
  }
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour'),
    minute: get('minute'),
    second: get('second'),
  }
}

/** Calendar date in Casablanca as YYYY-MM-DD, suitable for grouping daily reports. */
export function casablancaDateKey(input: Date | string): string {
  const date = typeof input === 'string' ? new Date(input) : input
  const parts = casablancaParts(date)
  return `${String(parts.year).padStart(4, '0')}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`
}

/** Display date as dd/MM/yyyy in Casablanca time. */
export function formatCasablancaDate(input: Date | string): string {
  const date = typeof input === 'string' ? new Date(input) : input
  const parts = casablancaParts(date)
  return `${String(parts.day).padStart(2, '0')}/${String(parts.month).padStart(2, '0')}/${String(parts.year).padStart(4, '0')}`
}

export function formatCasablancaDateTime(input: Date | string): string {
  const date = typeof input === 'string' ? new Date(input) : input
  const parts = casablancaParts(date)
  return `${formatCasablancaDate(date)} ${String(parts.hour).padStart(2, '0')}:${String(parts.minute).padStart(2, '0')}`
}

/** Offset in minutes from UTC at a given instant (Africa/Casablanca changes around Ramadan). */
export function casablancaOffsetMinutes(input: Date | string): number {
  const date = typeof input === 'string' ? new Date(input) : input
  const parts = casablancaParts(date)
  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  )
  return Math.round((asUtc - date.getTime()) / 60_000)
}
