import { centimes, sumCentimes, type Centimes } from './money'
import { computeDocument, type DocumentLineInput, type DocumentTotals, type TaxMode } from './tax'

export interface InvoiceParty {
  readonly name: string
  readonly ice?: string
  readonly ifNumber?: string
  readonly rc?: string
  readonly address?: string
  readonly phone?: string
  readonly email?: string
}

export interface BusinessLegalIdentity extends InvoiceParty {
  readonly legalForm?: string
  readonly capital?: string
  readonly patente?: string
  readonly cnss?: string
  readonly rib?: string
  readonly city?: string
  readonly subjectToTva: boolean
}

export interface InvoiceTemplateData {
  readonly number: string
  readonly type: 'facture' | 'avoir' | 'devis' | 'commande' | 'bl' | 'ticket'
  readonly issuedAt: string
  readonly dueDate?: string
  readonly seller: BusinessLegalIdentity
  readonly buyer?: InvoiceParty
  readonly lines: readonly DocumentLineInput[]
  readonly taxMode: TaxMode
  readonly paymentTerms?: string
  readonly notes?: string
}

export function validateInvoiceTemplate(data: InvoiceTemplateData): readonly string[] {
  const issues: string[] = []
  if (data.seller.name.trim().length === 0) issues.push('seller.name')
  if (
    data.seller.subjectToTva &&
    data.seller.ice !== undefined &&
    !/^\d{15}$/.test(data.seller.ice.replace(/[\s-]/g, ''))
  ) {
    issues.push('seller.ice')
  }
  if (data.lines.length === 0) issues.push('lines')
  for (const line of data.lines) {
    if (line.quantityMilli === 0) issues.push(`line.${line.id}.quantity`)
    if (line.unitPrice < 0) issues.push(`line.${line.id}.price`)
  }
  return issues
}

export function invoiceTotals(data: InvoiceTemplateData): DocumentTotals {
  return computeDocument(data.lines)
}

export function amountPaidStatus(total: Centimes, paid: Centimes): 'unpaid' | 'partial' | 'paid' {
  const value = Number(paid)
  if (value <= 0) return 'unpaid'
  if (value >= Number(total)) return 'paid'
  return 'partial'
}

export function paidSummary(total: Centimes, paid: Centimes): { readonly remaining: Centimes } {
  const remaining = Number(total) - Number(paid)
  return { remaining: centimes(remaining > 0 ? remaining : 0) }
}

export function documentTotal(lines: readonly DocumentLineInput[]): DocumentTotals {
  return computeDocument(lines)
}

export function totalOf(values: readonly Centimes[]): Centimes {
  return sumCentimes(values)
}
