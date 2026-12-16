import type { Locale, TranslationKey } from '@managie/i18n'
import type { PaymentMethod } from '@managie/domain'

export const paymentMethodKeys: Record<PaymentMethod, TranslationKey> = {
  cash: 'pos.cash',
  card: 'pos.card',
  cheque: 'pos.cheque',
  transfer: 'pos.transfer',
  bill_of_exchange: 'pos.billOfExchange',
  mobile_wallet: 'pos.mobileWallet',
  credit: 'pos.credit',
}

export const unitKeys = {
  piece: 'products.unitPiece',
  kg: 'products.unitKg',
  litre: 'products.unitLitre',
  pack: 'products.unitPack',
} as const

export function localeForIntl(locale: Locale): string {
  return locale === 'ar' ? 'ar-MA-u-nu-latn' : locale === 'en' ? 'en-MA' : 'fr-MA'
}
