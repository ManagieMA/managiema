import { ApiError, isApiError } from '@managie/api-client'
import type { Translate } from '@/state/i18n'

/** Map API and network errors to a localized message. */
export function errorMessage(t: Translate, error: unknown): string {
  if (isApiError(error)) {
    if (error.status === 0) return t('shell.offline')
    switch (error.code) {
      case 'invalid_credentials':
        return t('auth.invalidCredentials')
      case 'unauthorized':
        return t('auth.sessionExpired')
      case 'forbidden':
        return t('errors.forbidden')
      case 'not_found':
        return t('errors.notFound')
      case 'conflict':
      case 'already_exists':
        return t('errors.conflict')
      case 'rate_limited':
        return t('errors.rateLimited')
      case 'pin_locked':
      case 'too_many_attempts':
        return t('errors.pinLocked')
      default:
        return error.detail || t('common.error')
    }
  }
  if (error instanceof Error && error.message) return error.message
  return t('common.error')
}

export function methodLabel(t: Translate, method: string): string {
  switch (method) {
    case 'cash':
      return t('pos.cash')
    case 'card':
      return t('pos.card')
    case 'cheque':
      return t('pos.cheque')
    case 'transfer':
      return t('pos.transfer')
    case 'bill_of_exchange':
      return t('pos.billOfExchange')
    case 'mobile_wallet':
      return t('pos.mobileWallet')
    case 'credit':
      return t('pos.credit')
    default:
      return method
  }
}

export function docTypeLabel(t: Translate, type: string): string {
  switch (type) {
    case 'devis':
      return t('documents.devis')
    case 'commande':
      return t('documents.commande')
    case 'bl':
      return t('documents.bl')
    case 'facture':
      return t('documents.facture')
    case 'avoir':
      return t('documents.avoir')
    case 'ticket':
      return t('documents.ticket')
    default:
      return type
  }
}

export function roleLabel(t: Translate, role: string): string {
  switch (role) {
    case 'owner':
      return t('settings.roleOwner')
    case 'manager':
      return t('settings.roleManager')
    case 'cashier':
      return t('settings.roleCashier')
    case 'accountant':
      return t('settings.roleAccountant')
    default:
      return role
  }
}

export function businessTypeLabel(t: Translate, type: string): string {
  switch (type) {
    case 'epicerie':
      return t('onboarding.grocery')
    case 'superette':
      return t('onboarding.superette')
    case 'boutique':
      return t('onboarding.boutique')
    case 'quincaillerie':
      return t('onboarding.hardware')
    case 'grossiste':
      return t('onboarding.wholesaler')
    case 'distributeur':
      return t('onboarding.distributor')
    default:
      return type
  }
}

/** Convert a major-unit text input ("12,50" or "12.50") to integer centimes. */
export function parseMoneyInput(raw: string): number {
  const clean = raw.replace(/\s/g, '').replace(',', '.')
  if (!/^-?(?:\d+(?:\.\d{0,3})?|\.\d{1,3})$/.test(clean)) return Number.NaN
  return Math.round(Number(clean) * 100)
}

export function moneyToInput(centimesValue: number): string {
  return (centimesValue / 100).toFixed(2)
}

/** Convert a quantity text input to thousandths. */
export function parseQtyInput(raw: string): number {
  const clean = raw.replace(/\s/g, '').replace(',', '.')
  if (!/^-?(?:\d+(?:\.\d{0,3})?|\.\d{1,3})$/.test(clean)) return Number.NaN
  return Math.round(Number(clean) * 1000)
}

export function qtyToInput(milli: number): string {
  const value = milli / 1000
  return Number.isInteger(value) ? String(value) : value.toFixed(3).replace(/0+$/, '').replace(/\.$/, '')
}

export function todayIsoDate(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Casablanca',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
  return parts
}

/** First instant of the current Casablanca day, as RFC 3339 (used for "today" reports). */
export function startOfTodayIso(): string {
  const now = new Date()
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Casablanca',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(now)
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '00'
  const localAsUtc = Date.UTC(Number(get('year')), Number(get('month')) - 1, Number(get('day')), Number(get('hour')), Number(get('minute')), Number(get('second')))
  const offsetMs = localAsUtc - now.getTime()
  const start = Date.UTC(Number(get('year')), Number(get('month')) - 1, Number(get('day'))) - offsetMs
  return new Date(start).toISOString()
}

export function startOfDayIso(daysAgo: number): string {
  const base = new Date(startOfTodayIso()).getTime()
  return new Date(base - daysAgo * 86_400_000).toISOString()
}

export function whatsappLink(phone: string | null | undefined, text: string): string {
  const digits = (phone ?? '').replace(/[^\d]/g, '')
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`
}

export { ApiError, isApiError }
