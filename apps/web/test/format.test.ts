import { describe, expect, it } from 'vitest'
import { moneyToInput, parseMoneyInput, parseQtyInput, qtyToInput } from '@/lib/format'

describe('web money and quantity inputs', () => {
  it('round-trips centimes through the form input without floats', () => {
    for (const centimes of [0, 5, 10, 1250, 123456, -1999]) {
      expect(parseMoneyInput(moneyToInput(centimes))).toBe(centimes)
    }
  })

  it('rejects more than two decimals for money instead of rounding', () => {
    expect(parseMoneyInput('12.345')).toBeNaN()
    expect(parseMoneyInput('0,001')).toBeNaN()
    expect(parseMoneyInput('12,50')).toBe(1250)
    expect(parseMoneyInput('.5')).toBe(50)
  })

  it('parses and formats quantities in thousandths', () => {
    expect(parseQtyInput('1,25')).toBe(1250)
    expect(parseQtyInput('1.2345')).toBeNaN()
    expect(qtyToInput(1250)).toBe('1.25')
    expect(qtyToInput(1000)).toBe('1')
  })
})
