import { centimes, divideRoundHalfUp, sumCentimes, type Centimes } from './money'

export type MovementKind =
  | 'opening'
  | 'purchase'
  | 'sale'
  | 'return_in'
  | 'return_out'
  | 'adjustment'
  | 'count'
  | 'transfer_in'
  | 'transfer_out'

export interface StockMovement {
  readonly id: string
  readonly productId: string
  readonly at: string
  readonly kind: MovementKind
  /** Signed quantity in thousandths of a unit. */
  readonly quantityMilli: number
  /** Unit cost in centimes for incoming movements that affect CMUP. */
  readonly unitCost?: Centimes
  readonly reason?: string
  readonly reference?: string
  readonly idempotencyKey?: string
}

export interface ProductStock {
  readonly productId: string
  readonly quantityMilli: number
  /** Weighted average unit cost (CMUP) in centimes. */
  readonly averageCost: Centimes
  readonly value: Centimes
  readonly negative: boolean
}

export interface LedgerOptions {
  readonly allowNegativeStock?: boolean
}

const incomingKinds = new Set<MovementKind>(['opening', 'purchase', 'return_in', 'transfer_in'])

/** Remove replayed commands/movements. The first occurrence wins. */
export function dedupeMovements(movements: readonly StockMovement[]): StockMovement[] {
  const seenIds = new Set<string>()
  const seenKeys = new Set<string>()
  const result: StockMovement[] = []
  for (const movement of movements) {
    if (seenIds.has(movement.id)) continue
    if (movement.idempotencyKey !== undefined && seenKeys.has(movement.idempotencyKey)) continue
    seenIds.add(movement.id)
    if (movement.idempotencyKey !== undefined) seenKeys.add(movement.idempotencyKey)
    result.push(movement)
  }
  return result
}

/** Weighted average cost after an incoming movement. Handles negative stock cleanly. */
export function weightedAverageCost(
  currentQtyMilli: number,
  currentAverageCost: Centimes,
  incomingQtyMilli: number,
  incomingUnitCost: Centimes,
): { readonly quantityMilli: number; readonly averageCost: Centimes } {
  if (incomingQtyMilli <= 0) {
    return { quantityMilli: currentQtyMilli + incomingQtyMilli, averageCost: currentAverageCost }
  }
  if (currentQtyMilli <= 0) {
    return {
      quantityMilli: currentQtyMilli + incomingQtyMilli,
      averageCost: incomingUnitCost,
    }
  }
  const numerator =
    BigInt(currentQtyMilli) * BigInt(currentAverageCost) +
    BigInt(incomingQtyMilli) * BigInt(incomingUnitCost)
  const denominator = BigInt(currentQtyMilli) + BigInt(incomingQtyMilli)
  return {
    quantityMilli: currentQtyMilli + incomingQtyMilli,
    averageCost: centimes(Number(divideRoundHalfUp(numerator, denominator))),
  }
}

function sortMovements(movements: readonly StockMovement[]): StockMovement[] {
  return [...movements].sort((a, b) => {
    if (a.at !== b.at) return a.at < b.at ? -1 : 1
    if (a.id !== b.id) return a.id < b.id ? -1 : 1
    return 0
  })
}

export function applyLedger(
  movements: readonly StockMovement[],
  options: LedgerOptions = {},
): readonly ProductStock[] {
  const allowNegative = options.allowNegativeStock ?? true
  const ordered = sortMovements(dedupeMovements(movements))
  const state = new Map<string, { qty: number; avg: Centimes }>()
  for (const movement of ordered) {
    if (!Number.isInteger(movement.quantityMilli)) {
      throw new RangeError('Movement quantity must be an integer number of milli-units.')
    }
    const current = state.get(movement.productId) ?? { qty: 0, avg: centimes(0) }
    if (incomingKinds.has(movement.kind) && movement.quantityMilli > 0) {
      const cost = movement.unitCost ?? current.avg
      const next = weightedAverageCost(current.qty, current.avg, movement.quantityMilli, cost)
      state.set(movement.productId, { qty: next.quantityMilli, avg: next.averageCost })
      continue
    }
    const nextQty = current.qty + movement.quantityMilli
    if (!allowNegative && nextQty < 0) {
      throw new RangeError(`Negative stock is not allowed for ${movement.productId}.`)
    }
    state.set(movement.productId, { qty: nextQty, avg: current.avg })
  }
  const result: ProductStock[] = []
  for (const [productId, value] of state) {
    const valueCentimes = centimes(
      Number(divideRoundHalfUp(BigInt(value.qty) * BigInt(value.avg), 1000n)),
    )
    result.push({
      productId,
      quantityMilli: value.qty,
      averageCost: value.avg,
      value: valueCentimes,
      negative: value.qty < 0,
    })
  }
  return result
}

export function stockForProduct(
  movements: readonly StockMovement[],
  productId: string,
  options: LedgerOptions = {},
): ProductStock {
  const found = applyLedger(movements, options).find((stock) => stock.productId === productId)
  return (
    found ?? {
      productId,
      quantityMilli: 0,
      averageCost: centimes(0),
      value: centimes(0),
      negative: false,
    }
  )
}

export function totalStockValue(stocks: readonly ProductStock[]): Centimes {
  return sumCentimes(stocks.map((stock) => stock.value))
}
