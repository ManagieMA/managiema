/** Map API sale/business shapes (snake_case) to the shared ReceiptData. */
import type { ReceiptBusiness, ReceiptData, ReceiptLine, ReceiptPayment, ReceiptTvaLine } from './types'

export interface BusinessLike {
  name: string
  name_ar?: string | null
  address?: string | null
  city?: string | null
  phone?: string | null
  ice?: string | null
  if_number?: string | null
  rc?: string | null
  patente?: string | null
  subject_to_tva?: boolean
}

export interface SaleLike {
  id: string
  ref_: string
  at: string
  customer_id?: string | null
  subtotal: number
  tax: number
  total: number
  paid: number
  change_due: number
  payment_method: string
  note?: string | null
}

export interface SaleLineLike {
  name: string
  quantity_milli: number
  unit_price: number
  tax_bp: number
  net: number
  tax: number
  gross: number
  tax_mode?: string
}

export interface SalePaymentLike {
  method: string
  amount: number
}

export interface SaleDetailLike {
  sale: SaleLike
  lines: SaleLineLike[]
  payments: SalePaymentLike[]
}

export interface TicketBuildContext {
  business: BusinessLike
  logoDataUrl?: string | null
  cashierName?: string | null
  customerName?: string | null
  /** Server-derived amount still due (defaults to sale.total - sale.paid). */
  amountDue?: number | null
  /** Active pay link URL (QR content) when the ticket is on credit. */
  payUrl?: string | null
  /** Deadline date `YYYY-MM-DD`. */
  deadline?: string | null
  previousBalance?: number | null
  newBalance?: number | null
  digitalUrl?: string | null
  reprint?: boolean
  /** Progress info recorded as lines (e.g. for a payment receipt). */
  paymentReceipt?: { amount: number; method: string; reference?: string | null; remaining: number } | null
  kind?: 'ticket' | 'payment_receipt'
  /** Product unit resolver (kg, litre, piece). */
  unitFor?: (line: SaleLineLike) => string | null
  /** Arabic product names when known. */
  arabicNameFor?: (line: SaleLineLike) => string | null
}

/** Group TVA by rate in basis points. */
export function tvaBreakdown(lines: SaleLineLike[]): ReceiptTvaLine[] {
  const map = new Map<number, ReceiptTvaLine>()
  for (const line of lines) {
    const bp = line.tax_bp
    const prev = map.get(bp) ?? { rateBp: bp, net: 0, tax: 0, gross: 0 }
    prev.net += line.net
    prev.tax += line.tax
    prev.gross += line.gross
    map.set(bp, prev)
  }
  return [...map.values()].sort((a, b) => b.rateBp - a.rateBp)
}

export function toReceiptBusiness(business: BusinessLike, logoDataUrl?: string | null): ReceiptBusiness {
  return {
    name: business.name,
    nameAr: business.name_ar ?? business.name,
    address: business.address ?? null,
    city: business.city ?? null,
    phone: business.phone ?? null,
    ice: business.ice ?? null,
    ifNumber: business.if_number ?? null,
    rc: business.rc ?? null,
    patente: business.patente ?? null,
    logoDataUrl: logoDataUrl ?? null,
  }
}

export function buildTicketData(detail: SaleDetailLike, ctx: TicketBuildContext): ReceiptData {
  const sale = detail.sale
  const lines: ReceiptLine[] = detail.lines.map((line) => ({
    name: line.name,
    nameAr: ctx.arabicNameFor?.(line) ?? null,
    quantityMilli: line.quantity_milli,
    unitPrice: line.unit_price,
    lineTotal: line.gross,
    discount: null,
    unit: ctx.unitFor?.(line) ?? null,
  }))
  const payments: ReceiptPayment[] = detail.payments.map((p) => ({ method: p.method, amount: p.amount }))
  const tendered = payments.filter((p) => p.method !== 'credit').reduce((sum, p) => sum + p.amount, 0)
  const amountDue = ctx.amountDue ?? Math.max(0, sale.total - sale.paid)
  const credit = amountDue > 0
    ? {
        due: amountDue,
        deposit: sale.paid,
        deadline: ctx.deadline ?? null,
        payUrl: ctx.payUrl ?? null,
        previousBalance: ctx.previousBalance ?? null,
        newBalance: ctx.newBalance ?? null,
      }
    : null
  return {
    kind: ctx.kind ?? 'ticket',
    ref: sale.ref_,
    at: sale.at,
    register: null,
    cashier: ctx.cashierName ?? null,
    customerName: ctx.customerName ?? null,
    business: toReceiptBusiness(ctx.business, ctx.logoDataUrl ?? null),
    lines,
    subtotal: sale.subtotal,
    discount: 0,
    total: sale.total,
    tvaLines: tvaBreakdown(detail.lines),
    subjectToTva: ctx.business.subject_to_tva !== false,
    payments,
    tendered,
    changeDue: sale.change_due,
    paid: sale.paid,
    amountDue,
    credit,
    paymentReceipt: ctx.paymentReceipt ?? null,
    reprint: Boolean(ctx.reprint),
    digitalUrl: ctx.digitalUrl ?? null,
  }
}
