import { describe, expect, it } from 'vitest'
import { applyLedger, finance, formatMoney, validateInvoiceTemplate } from './helpers'
import {
  businessIdentity,
  customers,
  demoBusiness,
  demoStocks,
  demoSummary,
  invoices,
  movements,
  products,
  saleItemCount,
  saleTotal,
  sales,
  taxRates,
} from '../src'

describe('canonical fixtures', () => {
  it('derives every dashboard count from the same dataset', () => {
    expect(products).toHaveLength(12)
    expect(demoSummary.lowStockCount).toBe(6)
    expect(products.filter((product) => product.stockMilli < product.minStockMilli)).toHaveLength(
      demoSummary.lowStockCount,
    )
    expect(demoSummary.todaySalesCount).toBe(2)
    expect(demoSummary.todaySalesTotal).toBe(246000)
    expect(formatMoney('fr', finance(demoSummary.todaySalesTotal))).toBe('2 460,00 DH')
  })

  it('keeps stock equal to the sum of ledger movements', () => {
    const ledgerStocks = applyLedger(movements)
    for (const product of products) {
      const found = ledgerStocks.find((stock) => stock.productId === product.id)
      expect(found?.quantityMilli).toBe(product.stockMilli)
    }
    expect(demoBusiness.legalIceValid).toBe(true)
    expect(demoStocks.length).toBeGreaterThan(0)
  })

  it('keeps sale totals, item counts and invoice references consistent', () => {
    for (const sale of sales) {
      expect(saleTotal(sale)).toBeGreaterThan(0)
      expect(saleItemCount(sale)).toBeGreaterThan(0)
    }
    expect(sales[0]?.id).toBe('s1')
    expect(invoices).toHaveLength(4)
    expect(customers).toHaveLength(4)
    expect(taxRates.map((rate) => rate.rateBasisPoints)).toEqual([2000, 1400, 1000, 700, 0])
    expect(validateInvoiceTemplate(businessIdentity)).toEqual([])
  })
})
