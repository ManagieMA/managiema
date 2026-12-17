import type { Centimes } from './money'

const FR_UNITS = [
  'zéro',
  'un',
  'deux',
  'trois',
  'quatre',
  'cinq',
  'six',
  'sept',
  'huit',
  'neuf',
  'dix',
  'onze',
  'douze',
  'treize',
  'quatorze',
  'quinze',
  'seize',
  'dix-sept',
  'dix-huit',
  'dix-neuf',
] as const

const FR_TENS = ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante'] as const

function frenchUnder100(value: number): string {
  if (value < 20) return FR_UNITS[value] ?? ''
  if (value < 70) {
    const ten = Math.floor(value / 10)
    const unit = value % 10
    const word = FR_TENS[ten] ?? ''
    if (unit === 0) return word
    if (unit === 1) return `${word} et un`
    return `${word}-${FR_UNITS[unit] ?? ''}`
  }
  if (value < 80) {
    const rest = value - 60
    if (rest === 11) return 'soixante et onze'
    return `soixante-${FR_UNITS[rest] ?? ''}`
  }
  const rest = value - 80
  if (rest === 0) return 'quatre-vingts'
  return `quatre-vingt-${FR_UNITS[rest] ?? ''}`
}

function frenchUnder1000(value: number): string {
  const hundred = Math.floor(value / 100)
  const rest = value % 100
  const parts: string[] = []
  if (hundred === 1) parts.push('cent')
  else if (hundred > 1) parts.push(`${FR_UNITS[hundred] ?? ''} cent${rest === 0 ? 's' : ''}`)
  if (rest > 0) parts.push(frenchUnder100(rest))
  return parts.join(' ')
}

function frenchInteger(value: number): string {
  if (value < 1000) return frenchUnder1000(value)
  const scales = [
    { size: 1_000_000_000, one: 'milliard', many: 'milliards' },
    { size: 1_000_000, one: 'million', many: 'millions' },
    { size: 1_000, one: 'mille', many: 'mille' },
  ] as const
  let remaining = value
  const parts: string[] = []
  for (const scale of scales) {
    const count = Math.floor(remaining / scale.size)
    remaining %= scale.size
    if (count === 0) continue
    if (scale.size === 1000) {
      parts.push(count === 1 ? 'mille' : `${frenchUnder1000(count)} mille`)
    } else if (count === 1) {
      parts.push(`un ${scale.one}`)
    } else {
      parts.push(`${frenchInteger(count)} ${scale.many}`)
    }
  }
  if (remaining > 0) parts.push(frenchUnder1000(remaining))
  return parts.join(' ')
}

const AR_UNITS = [
  'صفر',
  'واحد',
  'اثنان',
  'ثلاثة',
  'أربعة',
  'خمسة',
  'ستة',
  'سبعة',
  'ثمانية',
  'تسعة',
  'عشرة',
  'أحد عشر',
  'اثنا عشر',
  'ثلاثة عشر',
  'أربعة عشر',
  'خمسة عشر',
  'ستة عشر',
  'سبعة عشر',
  'ثمانية عشر',
  'تسعة عشر',
] as const
const AR_TENS = [
  '',
  '',
  'عشرون',
  'ثلاثون',
  'أربعون',
  'خمسون',
  'ستون',
  'سبعون',
  'ثمانون',
  'تسعون',
] as const
const AR_HUNDREDS = [
  '',
  'مائة',
  'مائتان',
  'ثلاثمائة',
  'أربعمائة',
  'خمسمائة',
  'ستمائة',
  'سبعمائة',
  'ثمانمائة',
  'تسعمائة',
] as const

function arabicUnder100(value: number): string {
  if (value < 20) return AR_UNITS[value] ?? ''
  const ten = Math.floor(value / 10)
  const unit = value % 10
  const tens = AR_TENS[ten] ?? ''
  if (unit === 0) return tens
  return `${AR_UNITS[unit] ?? ''} و${tens}`
}

function arabicUnder1000(value: number): string {
  const hundred = Math.floor(value / 100)
  const rest = value % 100
  const parts: string[] = []
  if (hundred > 0) parts.push(AR_HUNDREDS[hundred] ?? '')
  if (rest > 0) parts.push(arabicUnder100(rest))
  return parts.join(' و')
}

function arabicInteger(value: number): string {
  if (value < 1000) return arabicUnder1000(value)
  const scales = [
    { size: 1_000_000_000, one: 'مليار', two: 'ملياران', few: 'مليارات', many: 'ملياراً' },
    { size: 1_000_000, one: 'مليون', two: 'مليونان', few: 'ملايين', many: 'مليوناً' },
    { size: 1_000, one: 'ألف', two: 'ألفان', few: 'آلاف', many: 'ألفاً' },
  ] as const
  let remaining = value
  const parts: string[] = []
  for (const scale of scales) {
    const count = Math.floor(remaining / scale.size)
    remaining %= scale.size
    if (count === 0) continue
    if (count === 1) parts.push(scale.one)
    else if (count === 2) parts.push(scale.two)
    else if (count <= 10) parts.push(`${arabicInteger(count)} ${scale.few}`)
    else parts.push(`${arabicInteger(count)} ${scale.many}`)
  }
  if (remaining > 0) parts.push(arabicUnder1000(remaining))
  return parts.join(' و')
}

function frenchCurrency(amount: number, unit: 'dirham' | 'centime'): string {
  if (amount <= 1) return `${amount === 0 ? 'zéro' : 'un'} ${unit}`
  return `${frenchInteger(amount)} ${unit}s`
}

function arabicCurrency(amount: number, unit: 'dirham' | 'centime'): string {
  if (amount === 0) return `صفر ${unit === 'dirham' ? 'درهم' : 'سنتيم'}`
  if (amount === 1) return unit === 'dirham' ? 'درهم واحد' : 'سنتيم واحد'
  if (amount === 2) return unit === 'dirham' ? 'درهمان' : 'سنتيمان'
  const word = arabicInteger(amount)
  if (amount <= 10) return `${word} ${unit === 'dirham' ? 'دراهم' : 'سنتيمات'}`
  return `${word} ${unit === 'dirham' ? 'درهماً' : 'سنتيماً'}`
}

/** Convert an integer amount in centimes to Moroccan dirham words. */
export function amountInWords(locale: 'fr' | 'ar', amount: Centimes): string {
  const negative = amount < 0
  const absolute = Math.abs(Number(amount))
  const dirhams = Math.floor(absolute / 100)
  const centimesPart = absolute % 100
  if (locale === 'fr') {
    const main = frenchCurrency(dirhams, 'dirham')
    const cents = centimesPart === 0 ? '' : ` et ${frenchCurrency(centimesPart, 'centime')}`
    return `${negative ? 'moins ' : ''}${main}${cents}`
  }
  const main = arabicCurrency(dirhams, 'dirham')
  const cents = centimesPart === 0 ? '' : ` و${arabicCurrency(centimesPart, 'centime')}`
  return `${negative ? 'سالب ' : ''}${main}${cents}`
}
