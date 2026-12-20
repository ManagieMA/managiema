/** Shared types for the receipt layout IR and renderers. */

export type ReceiptLanguage = 'fr' | 'ar' | 'bi'
export type TemplateId = 'classique' | 'compact' | 'detaille'
export type PaperWidthMm = 58 | 80 | 148 | 210
export type FontSize = 'normal' | 'large'

/** Payment methods printed on tickets (keys match the API `payment_method`). */
export type PaymentMethodKey =
  | 'cash'
  | 'card'
  | 'cheque'
  | 'transfer'
  | 'bill_of_exchange'
  | 'mobile_wallet'
  | 'credit'
  | 'online'

export interface ReceiptBusiness {
  name: string
  nameAr?: string | null
  address?: string | null
  city?: string | null
  phone?: string | null
  ice?: string | null
  ifNumber?: string | null
  rc?: string | null
  patente?: string | null
  logoDataUrl?: string | null
}

export interface ReceiptLine {
  name: string
  nameAr?: string | null
  quantityMilli: number
  unitPrice: number
  /** Line total in centimes (TTC, after line discount). */
  lineTotal: number
  /** Line discount in centimes (optional). */
  discount?: number | null
  /** Product unit (`piece`, `kg`, `litre`, `pack`). */
  unit?: string | null
}

export interface ReceiptTvaLine {
  rateBp: number
  net: number
  tax: number
  gross: number
  label?: string | null
}

export interface ReceiptPayment {
  method: PaymentMethodKey | string
  amount: number
}

export interface ReceiptCredit {
  /** Amount still due on this ticket (centimes). */
  due: number
  /** Amount already paid at the counter (centimes). */
  deposit: number
  /** Deadline date (`YYYY-MM-DD`, Casablanca) or null. */
  deadline?: string | null
  /** Pay-by-QR URL; the QR is rendered only when present and due > 0. */
  payUrl?: string | null
  /** Optional previous customer balance (centimes), shown only when enabled. */
  previousBalance?: number | null
  /** Optional new customer balance (centimes), shown only when enabled. */
  newBalance?: number | null
}

export interface ReceiptData {
  kind: 'ticket' | 'payment_receipt'
  ref: string
  /** ISO 8601 instant. */
  at: string
  register?: string | null
  cashier?: string | null
  customerName?: string | null
  business: ReceiptBusiness
  lines: ReceiptLine[]
  subtotal: number
  discount: number
  total: number
  /** TVA breakdown by rate (empty for exempt businesses). */
  tvaLines: ReceiptTvaLine[]
  subjectToTva: boolean
  payments: ReceiptPayment[]
  tendered: number
  changeDue: number
  paid: number
  /** Amount still due (credit). */
  amountDue: number
  /** Credit block data when the ticket is not fully paid (or was on credit). */
  credit?: ReceiptCredit | null
  /** Payment receipt details (kind = payment_receipt). */
  paymentReceipt?: {
    amount: number
    method: string
    reference?: string | null
    remaining: number
  } | null
  /** Printed copy is a reprint: shows DUPLICATA. */
  reprint: boolean
  /** Digital copy URL (receipt web page / PDF). */
  digitalUrl?: string | null
  /** URL of the managie site for the footer. */
  brandUrl?: string | null
}

export interface ReceiptOptions {
  template: TemplateId
  paperWidth: PaperWidthMm
  language: ReceiptLanguage
  fontSize: FontSize
  showLogo: boolean
  showLegal: boolean
  showTva: boolean
  showPayments: boolean
  showTendered: boolean
  showBarcode: boolean
  showDigitalQr: boolean
  showPoweredBy: boolean
  showBalance: boolean
  /** Custom thank-you line (FR). */
  footerText?: string | null
  /** Custom thank-you line (AR). */
  footerTextAr?: string | null
  returnPolicy?: string | null
  returnPolicyAr?: string | null
  whatsapp?: string | null
  /** Optional arch divider motif between sections. */
  archDivider: boolean
}

export const DEFAULT_RECEIPT_OPTIONS: ReceiptOptions = {
  template: 'classique',
  paperWidth: 80,
  language: 'fr',
  fontSize: 'normal',
  showLogo: true,
  showLegal: true,
  showTva: true,
  showPayments: true,
  showTendered: true,
  showBarcode: true,
  showDigitalQr: true,
  showPoweredBy: true,
  showBalance: false,
  footerText: null,
  footerTextAr: null,
  returnPolicy: null,
  returnPolicyAr: null,
  whatsapp: null,
  archDivider: true,
}

/** Default paper width for a template. */
export function defaultWidthForTemplate(template: TemplateId): PaperWidthMm {
  if (template === 'compact') return 58
  if (template === 'detaille') return 148
  return 80
}
