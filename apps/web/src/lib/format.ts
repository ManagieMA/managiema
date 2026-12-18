import { ApiError, isApiError } from '@managie/api-client'
import type { useI18n } from './i18n'
import type { BadgeTone } from '@managie/ui-web'

type I18n = ReturnType<typeof useI18n>

export function errorMessage(t: I18n['t'], error: unknown): string {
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

export function paymentStatusTone(status: string): BadgeTone {
  switch (status) {
    case 'paid':
      return 'success'
    case 'partial':
      return 'warning'
    case 'late':
    case 'overdue':
      return 'danger'
    default:
      return 'neutral'
  }
}

export function docStatusLabel(t: I18n['t'], status: string): string {
  switch (status) {
    case 'draft':
      return t('status.draft')
    case 'issued':
      return t('status.issued')
    case 'paid':
      return t('status.paid')
    case 'partial':
      return t('status.partial')
    case 'late':
      return t('status.late')
    case 'pending':
      return t('status.pending')
    case 'open':
      return t('status.open')
    case 'closed':
      return t('status.closed')
    default:
      return status
  }
}

export function docStatusTone(status: string): BadgeTone {
  switch (status) {
    case 'issued':
    case 'paid':
    case 'closed':
      return 'success'
    case 'partial':
    case 'open':
      return 'warning'
    case 'late':
      return 'danger'
    default:
      return 'neutral'
  }
}

export function methodLabel(t: I18n['t'], method: string): string {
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
    case 'mixed':
      return t('pos.mixed')
    default:
      return method
  }
}

export function docTypeLabel(t: I18n['t'], type: string): string {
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
      return t('documents.facture')
    default:
      return type
  }
}

export function roleLabel(t: I18n['t'], role: string): string {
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

/** Convert a major-unit text input ("12,50", "12.50" or ".5") to integer centimes. */
export function parseMoneyInput(raw: string): number {
  const clean = raw.trim().replace(/\s/g, '').replace(',', '.')
  if (!/^-?(?:\d+(?:\.\d{0,3})?|\.\d{1,3})$/.test(clean)) return Number.NaN
  if (clean === '.' || clean === '-' || clean === '-.') return Number.NaN
  return Math.round(Number(clean) * 100)
}

export function moneyToInput(centimesValue: number): string {
  return (centimesValue / 100).toFixed(2)
}

/** Convert a quantity text input to thousandths ("1", "1.", ".5", "1,25"). */
export function parseQtyInput(raw: string): number {
  const clean = raw.trim().replace(/\s/g, '').replace(',', '.')
  if (!/^-?(?:\d+(?:\.\d{0,3})?|\.\d{1,3})$/.test(clean)) return Number.NaN
  if (clean === '.' || clean === '-' || clean === '-.') return Number.NaN
  return Math.round(Number(clean) * 1000)
}

export function qtyToInput(milli: number): string {
  const value = milli / 1000
  return Number.isInteger(value) ? String(value) : value.toFixed(3).replace(/0+$/, '').replace(/\.$/, '')
}

export function todayIsoDate(): string {
  const now = new Date()
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
  return parts
}

/**
 * Casablanca calendar date for today as YYYY-MM-DD.
 * Report endpoints read date-only bounds as 00:00 Casablanca time, so the day boundary
 * is computed on the server (stable value, no client timezone or millisecond drift).
 */
export function startOfTodayIso(): string {
  return todayIsoDate()
}

/** Casablanca calendar date `daysAgo` days before today, as YYYY-MM-DD. */
export function startOfDayIso(daysAgo: number): string {
  const base = new Date(`${todayIsoDate()}T00:00:00Z`)
  base.setUTCDate(base.getUTCDate() - daysAgo)
  return base.toISOString().slice(0, 10)
}

export function whatsappLink(phone: string | null | undefined, text: string): string {
  const digits = (phone ?? '').replace(/[^\d]/g, '')
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`
}

export { ApiError, isApiError }
