import { centimes, sumCentimes, type Centimes } from './money'

export type PaymentMethod =
  'cash' | 'card' | 'cheque' | 'transfer' | 'bill_of_exchange' | 'mobile_wallet' | 'credit'

export interface InvoiceBalance {
  readonly id: string
  readonly issuedAt: string
  readonly dueDate: string
  readonly total: Centimes
  readonly paid: Centimes
}

export interface PaymentAllocation {
  readonly invoiceId: string
  readonly amount: Centimes
}

export interface AllocationResult {
  readonly allocations: readonly PaymentAllocation[]
  readonly unallocated: Centimes
  readonly invoices: readonly InvoiceBalance[]
}

export function invoiceRemaining(invoice: InvoiceBalance): Centimes {
  const remaining = Number(invoice.total) - Number(invoice.paid)
  return centimes(remaining > 0 ? remaining : 0)
}

export function customerBalance(invoices: readonly InvoiceBalance[]): Centimes {
  return sumCentimes(invoices.map((invoice) => invoiceRemaining(invoice)))
}

/** Allocate a payment to the oldest unpaid invoices first (FIFO). */
export function allocatePayment(
  invoices: readonly InvoiceBalance[],
  amount: Centimes,
): AllocationResult {
  if (amount < 0) throw new RangeError('Payment amount must be non-negative.')
  const ordered = [...invoices].sort((a, b) => {
    if (a.dueDate !== b.dueDate) return a.dueDate < b.dueDate ? -1 : 1
    if (a.issuedAt !== b.issuedAt) return a.issuedAt < b.issuedAt ? -1 : 1
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  })
  let remaining = amount
  const allocations: PaymentAllocation[] = []
  const updated = ordered.map((invoice) => {
    const outstanding = invoiceRemaining(invoice)
    if (remaining <= 0 || outstanding <= 0) return invoice
    const applied = centimes(Math.min(Number(remaining), Number(outstanding)))
    remaining = centimes(Number(remaining) - Number(applied))
    allocations.push({ invoiceId: invoice.id, amount: applied })
    return { ...invoice, paid: sumCentimes([invoice.paid, applied]) }
  })
  return { allocations, unallocated: remaining, invoices: updated }
}

export function creditAvailable(creditLimit: Centimes, balance: Centimes): Centimes {
  const available = Number(creditLimit) - Number(balance)
  return centimes(available > 0 ? available : 0)
}

export function isOverdue(invoice: InvoiceBalance, asOfDate: string): boolean {
  return invoiceRemaining(invoice) > 0 && invoice.dueDate < asOfDate
}
