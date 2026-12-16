import {
  applyLedger as ledgerApply,
  centimes,
  formatMoney as formatDomainMoney,
  validateInvoiceTemplate as validateDomainInvoice,
} from '@managie/domain'

export const applyLedger = ledgerApply
export const finance = centimes
export const formatMoney = formatDomainMoney
export const validateInvoiceTemplate = (identity: {
  readonly name: string
  readonly ice?: string
  readonly subjectToTva: boolean
}): readonly string[] =>
  validateDomainInvoice({
    number: 'FA-2026-0001',
    type: 'facture',
    issuedAt: '2026-12-16T00:00:00.000Z',
    seller: identity,
    lines: [
      {
        id: 'l1',
        unitPrice: centimes(1000),
        quantityMilli: 1000,
        taxRateBasisPoints: 2000,
        taxMode: 'ttc',
      },
    ],
    taxMode: 'ttc',
  })
