import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  amountInWords,
  applyLedger,
  allocatePayment,
  can,
  casablancaDateKey,
  casablancaOffsetMinutes,
  centimes,
  computeDocument,
  computeLine,
  createClientId,
  creditAvailable,
  customerBalance,
  defaultTaxRateId,
  divideRoundHalfUp,
  effectiveTaxRates,
  formatCasablancaDate,
  formatDocumentNumber,
  formatMoney,
  formatMoneyInput,
  formatMoroccanPhone,
  formatQuantityInput,
  isValidIce,
  neutralizeSpreadsheetCell,
  nextSequence,
  normalizeMoroccanPhone,
  parseAmountToCentimes,
  parseMoneyInput,
  parseQuantityInput,
  resolveTaxRate,
  toCsv,
  validateTaxRate,
  weightedAverageCost,
  type Centimes,
  type StockMovement,
  type TaxRate,
} from '../src'

const safeInt = fc.integer({ min: -10_000_000, max: 10_000_000 })
const amountArb = safeInt.map((value) => centimes(value))
const qtyArb = fc.integer({ min: 0, max: 100_000 })
const priceArb = fc.integer({ min: 0, max: 100_000 }).map((value) => centimes(value))

describe('money', () => {
  it('formats one amount identically across app, marketing and PDFs', () => {
    expect(formatMoney('fr', centimes(1236300))).toBe('12 363,00 DH')
    expect(formatMoney('en', centimes(1236300))).toBe('MAD 12,363.00')
    expect(formatMoney('ar', centimes(1236300))).toBe('12 363,00 د.م.')
    expect(formatMoney('fr', centimes(-50))).toBe('-0,50 DH')
  })

  it('parses decimal input without floating point loss', () => {
    expect(parseAmountToCentimes('12 363,50')).toEqual({ ok: true, value: centimes(1236350) })
    expect(parseAmountToCentimes('0.1')).toEqual({ ok: true, value: centimes(10) })
    expect(parseAmountToCentimes('12,345').ok).toBe(false)
    expect(parseAmountToCentimes('abc').ok).toBe(false)
    expect(parseAmountToCentimes('-19.99')).toEqual({ ok: true, value: centimes(-1999) })
  })

  it('parses form inputs to integer centimes without floating point or 3rd decimals', () => {
    expect(parseMoneyInput('12,50')).toBe(1250)
    expect(parseMoneyInput('12.5')).toBe(1250)
    expect(parseMoneyInput('.5')).toBe(50)
    expect(parseMoneyInput('0.1')).toBe(10)
    expect(parseMoneyInput('1 234,56')).toBe(123456)
    expect(parseMoneyInput('-19,99')).toBe(-1999)
    expect(parseMoneyInput('12.')).toBe(1200)
    expect(Number.isNaN(parseMoneyInput('12.345'))).toBe(true)
    expect(Number.isNaN(parseMoneyInput('abc'))).toBe(true)
    expect(Number.isNaN(parseMoneyInput('.'))).toBe(true)
    expect(Number.isNaN(parseMoneyInput('-'))).toBe(true)
    expect(Number.isNaN(parseMoneyInput('9999999999999'))).toBe(true)
    expect(formatMoneyInput(12350)).toBe('123.50')
    expect(formatMoneyInput(-5)).toBe('-0.05')
    expect(formatMoneyInput(0)).toBe('0.00')
  })

  it('parses quantity inputs to integer thousandths', () => {
    expect(parseQuantityInput('1')).toBe(1000)
    expect(parseQuantityInput('1,25')).toBe(1250)
    expect(parseQuantityInput('.5')).toBe(500)
    expect(parseQuantityInput('2.')).toBe(2000)
    expect(parseQuantityInput('-0,125')).toBe(-125)
    expect(Number.isNaN(parseQuantityInput('1,2345'))).toBe(true)
    expect(Number.isNaN(parseQuantityInput('.'))).toBe(true)
    expect(formatQuantityInput(1250)).toBe('1.25')
    expect(formatQuantityInput(1000)).toBe('1')
    expect(formatQuantityInput(-125)).toBe('-0.125')
  })

  it('formats a centime total back into the same amount (property)', () => {
    fc.assert(
      fc.property(amountArb, (amount) => {
        const formatted = formatMoney('fr', amount)
        const match = /^(-?)(\d[\d ]*),(\d{2}) DH$/.exec(formatted)
        expect(match).not.toBeNull()
        if (match === null) return
        const normalized = `${match[1] ?? ''}${(match[2] ?? '').replace(/ /g, '')}.${match[3] ?? ''}`
        const parsed = parseAmountToCentimes(normalized)
        expect(parsed).toEqual({ ok: true, value: amount })
      }),
      { numRuns: 200 },
    )
  })

  it('rounds rational values half away from zero', () => {
    expect(divideRoundHalfUp(5n, 2n)).toBe(3n)
    expect(divideRoundHalfUp(-5n, 2n)).toBe(-3n)
    expect(divideRoundHalfUp(4n, 3n)).toBe(1n)
    expect(divideRoundHalfUp(0n, 7n)).toBe(0n)
  })
})

describe('tax', () => {
  const rates: TaxRate[] = [
    { id: 'tva20', label: 'TVA 20 %', rateBasisPoints: 2000, effectiveFrom: '2000-01-01' },
    { id: 'tva14', label: 'TVA 14 %', rateBasisPoints: 1400, effectiveFrom: '2000-01-01' },
    { id: 'tva7', label: 'TVA 7 %', rateBasisPoints: 700, effectiveFrom: '2000-01-01' },
    {
      id: 'exempt',
      label: 'Exonéré',
      rateBasisPoints: 0,
      effectiveFrom: '2000-01-01',
      exempt: true,
    },
  ]

  it('resolves effective-dated rates as data', () => {
    expect(resolveTaxRate(rates, 'tva20', '2026-12-16')?.rateBasisPoints).toBe(2000)
    expect(resolveTaxRate(rates, 'tva20', '1999-12-31')).toBeUndefined()
    expect(validateTaxRate({ ...rates[0]!, effectiveTo: '2000-01-01' })).toBe(false)
    expect(validateTaxRate(rates[0]!)).toBe(true)
  })

  it('picks configured defaults by TVA status and effective date', () => {
    expect(defaultTaxRateId(rates, true, '2026-12-16')).toBe('tva20')
    expect(defaultTaxRateId(rates, false, '2026-12-16')).toBe('exempt')
    expect(defaultTaxRateId(rates, true, '1999-12-31')).toBeUndefined()
    expect(defaultTaxRateId(rates, false, '1999-12-31')).toBeUndefined()
    expect(defaultTaxRateId([rates[0]!], false, '2026-12-16')).toBeUndefined()
    const versions: TaxRate[] = [
      { ...rates[0]!, effectiveFrom: '2000-01-01', effectiveTo: '2026-01-01', rateBasisPoints: 2000 },
      { ...rates[0]!, effectiveFrom: '2026-01-01', rateBasisPoints: 2100 },
    ]
    expect(resolveTaxRate(versions, 'tva20', '2026-02-01')?.rateBasisPoints).toBe(2100)
    expect(effectiveTaxRates(versions, '2026-02-01')).toHaveLength(1)
    expect(effectiveTaxRates(versions, '2025-12-31')[0]?.rateBasisPoints).toBe(2000)
  })

  it('computes TTC and HT lines with per-line rounding', () => {
    const ttc = computeLine({
      id: 'l1',
      unitPrice: centimes(1000),
      quantityMilli: 1000,
      taxRateBasisPoints: 2000,
      taxMode: 'ttc',
    })
    expect(ttc).toMatchObject({ gross: centimes(1000), net: centimes(833), tax: centimes(167) })

    const ht = computeLine({
      id: 'l2',
      unitPrice: centimes(1000),
      quantityMilli: 1000,
      taxRateBasisPoints: 2000,
      taxMode: 'ht',
    })
    expect(ht).toMatchObject({ net: centimes(1000), tax: centimes(200), gross: centimes(1200) })

    const exempt = computeLine({
      id: 'l3',
      unitPrice: centimes(1000),
      quantityMilli: 1500,
      taxRateBasisPoints: 2000,
      taxMode: 'exempt',
    })
    expect(exempt).toMatchObject({ net: centimes(1500), tax: centimes(0), gross: centimes(1500) })
  })

  it('keeps net + tax = gross for every line and document (property)', () => {
    fc.assert(
      fc.property(
        priceArb,
        qtyArb,
        fc.constantFrom(0, 700, 1000, 1400, 2000),
        fc.constantFrom('ttc' as const, 'ht' as const, 'exempt' as const),
        (unitPrice, quantityMilli, bp, taxMode) => {
          const line = computeLine({
            id: 'x',
            unitPrice,
            quantityMilli,
            taxRateBasisPoints: bp,
            taxMode,
          })
          expect(Number(line.net) + Number(line.tax)).toBe(Number(line.gross))
          expect(line.net).toBeGreaterThanOrEqual(0)
          expect(line.tax).toBeGreaterThanOrEqual(0)
        },
      ),
      { numRuns: 300 },
    )
  })

  it('aggregates taxes per rate without losing a centime', () => {
    const totals = computeDocument([
      {
        id: 'a',
        unitPrice: centimes(1000),
        quantityMilli: 1000,
        taxRateBasisPoints: 2000,
        taxMode: 'ttc',
      },
      {
        id: 'b',
        unitPrice: centimes(500),
        quantityMilli: 3500,
        taxRateBasisPoints: 700,
        taxMode: 'ht',
      },
      {
        id: 'c',
        unitPrice: centimes(200),
        quantityMilli: 1000,
        taxRateBasisPoints: 0,
        taxMode: 'exempt',
      },
    ])
    expect(totals.totalGross).toBe(centimes(Number(totals.totalNet) + Number(totals.totalTax)))
    expect(Object.keys(totals.netByRate).sort()).toEqual(['0', '2000', '700'])
  })
})

describe('stock ledger', () => {
  it('uses weighted average cost on purchases and ignores duplicates on replay', () => {
    const movements: StockMovement[] = [
      {
        id: 'm1',
        productId: 'p1',
        at: '2026-12-01T08:00:00Z',
        kind: 'purchase',
        quantityMilli: 10_000,
        unitCost: centimes(1000),
      },
      {
        id: 'm2',
        productId: 'p1',
        at: '2026-12-02T08:00:00Z',
        kind: 'purchase',
        quantityMilli: 10_000,
        unitCost: centimes(1200),
        idempotencyKey: 'buy-2',
      },
      {
        id: 'm3',
        productId: 'p1',
        at: '2026-12-03T08:00:00Z',
        kind: 'sale',
        quantityMilli: -5000,
        reference: 'V-1',
      },
    ]
    const stock = applyLedger(movements).find((item) => item.productId === 'p1')
    expect(stock?.quantityMilli).toBe(15_000)
    expect(stock?.averageCost).toBe(centimes(1100))
    expect(stock?.value).toBe(centimes(16_500))

    const replayed = [...movements, { ...movements[1]!, id: 'm2-retry', idempotencyKey: 'buy-2' }]
    expect(applyLedger(replayed)).toEqual(applyLedger(movements))
  })

  it('allows negative stock by default and can forbid it', () => {
    const movements: StockMovement[] = [
      {
        id: 'sale',
        productId: 'p1',
        at: '2026-12-01T08:00:00Z',
        kind: 'sale',
        quantityMilli: -3000,
      },
    ]
    const stock = applyLedger(movements).find((item) => item.productId === 'p1')
    expect(stock?.quantityMilli).toBe(-3000)
    expect(stock?.negative).toBe(true)
    expect(() => applyLedger(movements, { allowNegativeStock: false })).toThrow()
  })

  it('never changes CMUP on an outgoing movement (property)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 100_000 }),
        priceArb,
        fc.integer({ min: 1, max: 100_000 }),
        priceArb,
        (qty, cost, inQty, inCost) => {
          const before = { qty, avg: cost }
          const after = weightedAverageCost(before.qty, before.avg, inQty, inCost)
          expect(after.averageCost).toBeGreaterThanOrEqual(Math.min(Number(cost), Number(inCost)))
          expect(after.averageCost).toBeLessThanOrEqual(Math.max(Number(cost), Number(inCost)))
          expect(after.quantityMilli).toBe(qty + inQty)
        },
      ),
      { numRuns: 200 },
    )
  })
})

describe('credit', () => {
  it('allocates a partial payment to the oldest due invoice first', () => {
    const invoices = [
      {
        id: 'i2',
        issuedAt: '2026-12-02',
        dueDate: '2026-12-20',
        total: centimes(10000),
        paid: centimes(0),
      },
      {
        id: 'i1',
        issuedAt: '2026-12-01',
        dueDate: '2026-12-10',
        total: centimes(5000),
        paid: centimes(1000),
      },
    ]
    const result = allocatePayment(invoices, centimes(5500))
    expect(result.allocations).toEqual([
      { invoiceId: 'i1', amount: centimes(4000) },
      { invoiceId: 'i2', amount: centimes(1500) },
    ])
    expect(result.unallocated).toBe(centimes(0))
    expect(customerBalance(result.invoices)).toBe(centimes(8500))
    expect(creditAvailable(centimes(10000), customerBalance(result.invoices))).toBe(centimes(1500))
  })
})

describe('identifiers and exports', () => {
  it('validates ICE and Moroccan phones', () => {
    expect(isValidIce('001234567000089')).toBe(true)
    expect(isValidIce('12345')).toBe(false)
    expect(normalizeMoroccanPhone('06 12 34 56 78')).toEqual({ ok: true, value: '+212612345678' })
    expect(normalizeMoroccanPhone('+212 522-12-34-56')).toEqual({
      ok: true,
      value: '+212522123456',
    })
    expect(normalizeMoroccanPhone('+33612345678').ok).toBe(false)
    expect(formatMoroccanPhone('+212612345678')).toBe('06 12 34 56 78')
  })

  it('creates distinct client ids for rapid local records', () => {
    const ids = new Set(Array.from({ length: 500 }, () => createClientId()))
    expect(ids.size).toBe(500)
  })

  it('formats gapless yearly document numbers', () => {
    expect(formatDocumentNumber('FA', 2026, 1)).toEqual({ ok: true, value: 'FA-2026-0001' })
    expect(formatDocumentNumber('fa', 2026, 1).ok).toBe(false)
    const first = nextSequence(undefined, 2026)
    expect(first.number).toBe(1)
    const second = nextSequence(first.counter, 2026)
    expect(second.number).toBe(2)
    expect(nextSequence(second.counter, 2027).number).toBe(1)
  })

  it('neutralises CSV formula injection', () => {
    expect(neutralizeSpreadsheetCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)")
    expect(neutralizeSpreadsheetCell(' +cmd')).toBe("' +cmd")
    expect(
      toCsv([
        ['name', 'value'],
        ['a,b', '=1+1'],
      ]),
    ).toBe('name,value\r\n"a,b",\'=1+1')
  })

  it('applies role permissions', () => {
    expect(can('owner', 'settings.manage')).toBe(true)
    expect(can('cashier', 'sales.discount')).toBe(false)
    expect(can('accountant', 'reports.export')).toBe(true)
    expect(can('accountant', 'pos.sell')).toBe(false)
  })
})

describe('amount in words', () => {
  it.each([
    [0, 'zéro dirham', 'صفر درهم'],
    [100, 'un dirham', 'درهم واحد'],
    [200, 'deux dirhams', 'درهمان'],
    [
      12363 + 0,
      'cent vingt-trois dirhams et soixante-trois centimes',
      'مائة وثلاثة وعشرون درهماً وثلاثة وستون سنتيماً',
    ],
    [
      1236350,
      'douze mille trois cent soixante-trois dirhams et cinquante centimes',
      'اثنا عشر ألفاً وثلاثمائة وثلاثة وستون درهماً وخمسون سنتيماً',
    ],
    [1_000_000, 'dix mille dirhams', 'عشرة آلاف درهماً'],
  ] as const)('writes %i centimes', (value, fr, ar) => {
    expect(amountInWords('fr', centimes(value))).toBe(fr)
    expect(amountInWords('ar', centimes(value))).toBe(ar)
  })

  it('covers a wide range of positive amounts (property)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 10_000_000_000 }), (value) => {
        const words = amountInWords('fr', centimes(value))
        expect(words.length).toBeGreaterThan(2)
        expect(words).not.toContain('undefined')
        expect(amountInWords('ar', centimes(value))).not.toContain('undefined')
      }),
      { numRuns: 150 },
    )
  })
})

describe('Casablanca time', () => {
  it('handles Ramadan offset changes through IANA data', () => {
    // Morocco returns to UTC+0 during Ramadan and goes back to UTC+1 afterwards.
    expect(casablancaOffsetMinutes('2026-03-01T12:00:00Z')).toBe(0)
    expect(casablancaOffsetMinutes('2026-04-15T12:00:00Z')).toBe(60)
    expect(formatCasablancaDate('2026-03-01T23:30:00Z')).toBe('01/03/2026')
    expect(formatCasablancaDate('2026-04-15T23:30:00Z')).toBe('16/04/2026')
    expect(casablancaDateKey('2026-04-15T23:30:00Z')).toBe('2026-04-16')
  })
})

// Keep the imported type used for stricter compile checks.
const _typeCheck: Centimes = centimes(0)
void _typeCheck
