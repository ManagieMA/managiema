import AsyncStorage from '@react-native-async-storage/async-storage'
import {
  allocatePayment,
  applyLedger,
  casablancaDateKey,
  centimes,
  computeDocument,
  customerBalance as domainCustomerBalance,
  formatDocumentNumber,
  invoiceRemaining,
  isOverdue,
  nextSequence,
  parseAmountToCentimes,
  toCsv,
  type Centimes,
  type DocumentLineInput,
  type InvoiceBalance,
  type PaymentMethod,
  type ProductStock,
  type StockMovement,
  type TaxMode,
  type TaxRate,
} from '@managie/domain'
import {
  businessIdentity,
  categories as fixtureCategories,
  customers as fixtureCustomers,
  demoBusiness,
  FIXTURE_NOW,
  invoices as fixtureInvoices,
  movements as fixtureMovements,
  products as fixtureProducts,
  saleTotal,
  sales as fixtureSales,
  suppliers as fixtureSuppliers,
  taxRates as fixtureTaxRates,
  type CategoryFixture,
  type CustomerFixture,
  type InvoiceFixture,
  type ProductFixture,
  type SaleFixture,
  type SaleLineFixture,
  type SupplierFixture,
} from '@managie/fixtures'
import { create } from 'zustand'

const DEMO_KEY = 'managie.demo.v2'
const BUSINESS_KEY = 'managie.business.v2'

export type BusinessType = 'grocery' | 'superette' | 'cafe' | 'boutique' | 'wholesaler'

export interface BusinessIdentity {
  readonly name: string
  readonly legalForm: string
  readonly capital: string
  readonly address: string
  readonly city: string
  readonly ice: string
  readonly ifNumber: string
  readonly rc: string
  readonly rcTribunal: string
  readonly patente: string
  readonly cnss: string
  readonly rib: string
  readonly phone: string
  readonly email: string
  readonly subjectToTva: boolean
}

export interface BusinessProfile {
  readonly id: string
  readonly name: string
  readonly type: BusinessType
  readonly identity: BusinessIdentity
  readonly currency: 'MAD'
  readonly taxRates: readonly TaxRate[]
  readonly defaultTaxMode: TaxMode
  readonly allowNegativeStock: boolean
  readonly invoicePrefix: string
  readonly nextInvoiceSeq: number
  readonly nextSaleSeq: number
  readonly createdAt: string
}

export interface AppSale extends Omit<SaleFixture, 'paymentMethod'> {
  readonly paymentMethod: PaymentMethod
  readonly total: Centimes
  readonly discount: Centimes
  readonly cashier: string
}

export interface AppInvoice extends InvoiceFixture {
  readonly lines?: readonly SaleLineFixture[]
}

function saleTaxMode(data: BusinessData): 'ttc' | 'ht' {
  return data.business.defaultTaxMode === 'ht' ? 'ht' : 'ttc'
}

export function effectiveTaxBasisPoints(data: BusinessData, taxRateId: string): number {
  if (!data.business.identity.subjectToTva) return 0
  return data.business.taxRates.find((rate) => rate.id === taxRateId)?.rateBasisPoints ?? 0
}

export interface PaymentRecord {
  readonly id: string
  readonly customerId: string
  readonly amount: Centimes
  readonly method: PaymentMethod
  readonly at: string
  readonly allocations: readonly { readonly invoiceId: string; readonly amount: Centimes }[]
}

export interface CashSession {
  readonly id: string
  readonly openedAt: string
  readonly closedAt?: string
  readonly openingFloat: Centimes
  readonly cashIn: Centimes
  readonly cashOut: Centimes
  readonly salesTotal: Centimes
  readonly countedCash?: Centimes
  readonly expectedCash?: Centimes
  readonly difference?: Centimes
  readonly status: 'open' | 'closed'
}

export interface HeldTicket {
  readonly id: string
  readonly createdAt: string
  readonly lines: readonly SaleLineFixture[]
  readonly customerId?: string
  readonly discount: Centimes
}

export interface OutboxCommand {
  readonly id: string
  readonly type: string
  readonly at: string
  readonly summary: string
  readonly status: 'queued'
}

export interface BusinessData {
  readonly business: BusinessProfile
  readonly products: readonly ProductFixture[]
  readonly categories: readonly CategoryFixture[]
  readonly suppliers: readonly SupplierFixture[]
  readonly customers: readonly CustomerFixture[]
  readonly sales: readonly AppSale[]
  readonly invoices: readonly AppInvoice[]
  readonly payments: readonly PaymentRecord[]
  readonly movements: readonly StockMovement[]
  readonly heldTickets: readonly HeldTicket[]
  readonly cashSessions: readonly CashSession[]
  readonly outbox: readonly OutboxCommand[]
}

export interface CartLine {
  readonly productId: string
  readonly quantityMilli: number
}

export interface SaleInput {
  readonly lines: readonly CartLine[]
  readonly customerId?: string
  readonly paymentMethod: PaymentMethod
  readonly cashReceived?: Centimes
  readonly discount: Centimes
  readonly createInvoice?: boolean
  readonly cashier?: string
}

export type SaleError = 'empty' | 'payment' | 'customer' | 'negative_stock' | 'invalid'

export interface ProductInput {
  readonly nameFr: string
  readonly nameAr: string
  readonly sku: string
  readonly barcodes: readonly string[]
  readonly categoryId: string
  readonly supplierId: string
  readonly unit: ProductFixture['unit']
  readonly purchasePrice: Centimes
  readonly sellPrice: Centimes
  readonly taxRateId: string
  readonly minStockMilli: number
  readonly reorderQtyMilli: number
  readonly initialStockMilli: number
  readonly expiryDate?: string
}

export interface CustomerInput {
  readonly name: string
  readonly city: string
  readonly phone: string
  readonly ice?: string
  readonly creditLimit: Centimes
}

interface Persisted {
  readonly version: 2
  readonly day?: string
  readonly data: BusinessData
}

interface WorkspaceState {
  readonly mode: 'loading' | 'onboarding' | 'ready'
  readonly isDemo: boolean
  readonly data: BusinessData
  readonly initialized: boolean
  readonly startTarget: '/home' | '/pos'
  initialize: () => Promise<void>
  enterDemo: (target?: '/home' | '/pos') => Promise<void>
  createBusiness: (
    input: {
      readonly name: string
      readonly type: BusinessType
      readonly firstProduct?: ProductInput
    },
    target?: '/home' | '/pos',
  ) => Promise<void>
  completeSale: (
    input: SaleInput,
  ) =>
    | { readonly ok: true; readonly sale: AppSale; readonly invoice?: AppInvoice }
    | { readonly ok: false; readonly error: SaleError }
  holdTicket: (input: {
    readonly lines: readonly CartLine[]
    readonly customerId?: string
    readonly discount: Centimes
  }) => void
  resumeTicket: (id: string) => HeldTicket | undefined
  addProduct: (input: ProductInput) => ProductFixture
  updateProduct: (id: string, patch: Partial<ProductInput>) => void
  adjustStock: (productId: string, newQuantityMilli: number, reason: string) => boolean
  applyPhysicalCount: (counts: Readonly<Record<string, number>>) => void
  addCustomer: (input: CustomerInput) => CustomerFixture
  recordPayment: (customerId: string, amount: Centimes, method: PaymentMethod) => boolean
  openCashSession: (openingFloat: Centimes) => boolean
  cashMovement: (kind: 'in' | 'out', amount: Centimes) => void
  closeCashSession: (countedCash: Centimes) => CashSession | undefined
  updateBusiness: (patch: Partial<BusinessProfile>) => void
  updateIdentity: (patch: Partial<BusinessIdentity>) => void
  updateTaxRate: (id: string, rateBasisPoints: number) => void
  importProducts: (inputs: readonly ProductInput[]) => number
  deleteLocalData: () => Promise<void>
  exportJson: () => string
  exportCatalogueCsv: () => string
}

function emptyBusiness(): BusinessProfile {
  return {
    id: 'business',
    name: '',
    type: 'grocery',
    identity: {
      name: '',
      legalForm: '',
      capital: '',
      address: '',
      city: '',
      ice: '',
      ifNumber: '',
      rc: '',
      rcTribunal: '',
      patente: '',
      cnss: '',
      rib: '',
      phone: '',
      email: '',
      subjectToTva: true,
    },
    currency: 'MAD',
    taxRates: fixtureTaxRates,
    defaultTaxMode: 'ttc',
    allowNegativeStock: true,
    invoicePrefix: 'FA',
    nextInvoiceSeq: 1,
    nextSaleSeq: 1,
    createdAt: new Date().toISOString(),
  }
}

function emptyData(): BusinessData {
  return {
    business: emptyBusiness(),
    products: [],
    categories: fixtureCategories,
    suppliers: [],
    customers: [],
    sales: [],
    invoices: [],
    payments: [],
    movements: [],
    heldTickets: [],
    cashSessions: [],
    outbox: [],
  }
}

function demoData(): BusinessData {
  const sales: AppSale[] = fixtureSales.map((sale) => ({
    ...sale,
    total: saleTotal(sale),
    discount: centimes(0),
    cashier: 'Youssef B.',
  }))
  const business: BusinessProfile = {
    id: demoBusiness.id,
    name: demoBusiness.name,
    type: 'grocery',
    identity: businessIdentity,
    currency: 'MAD',
    taxRates: fixtureTaxRates,
    defaultTaxMode: 'ttc',
    allowNegativeStock: true,
    invoicePrefix: 'FA',
    nextInvoiceSeq: 5,
    nextSaleSeq: 1043,
    createdAt: '2026-12-01T08:00:00.000Z',
  }
  return {
    business,
    products: fixtureProducts,
    categories: fixtureCategories,
    suppliers: fixtureSuppliers,
    customers: fixtureCustomers,
    sales,
    invoices: fixtureInvoices,
    payments: [],
    movements: fixtureMovements,
    heldTickets: [],
    cashSessions: [
      {
        id: 'cash-demo-1',
        openedAt: '2026-12-16T08:00:00.000Z',
        openingFloat: centimes(50000),
        cashIn: centimes(0),
        cashOut: centimes(0),
        salesTotal: centimes(184000),
        status: 'open',
      },
    ],
    outbox: [],
  }
}

function isDemoUrl(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return new URLSearchParams(window.location.search).get('demo') === '1'
  } catch {
    return false
  }
}

function isBusinessData(value: unknown): value is BusinessData {
  if (typeof value !== 'object' || value === null) return false
  const candidate = value as Record<string, unknown>
  return (
    typeof candidate.business === 'object' &&
    candidate.business !== null &&
    Array.isArray(candidate.products) &&
    Array.isArray(candidate.customers) &&
    Array.isArray(candidate.sales) &&
    Array.isArray(candidate.invoices) &&
    Array.isArray(candidate.movements) &&
    Array.isArray(candidate.cashSessions)
  )
}

function parsePersisted(raw: string | null): Persisted | null {
  if (raw === null) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return null
    const candidate = parsed as Partial<Persisted>
    if (candidate.version !== 2 || !isBusinessData(candidate.data)) return null
    return candidate as Persisted
  } catch {
    return null
  }
}

function newId(prefix: string): string {
  const random = Math.random().toString(36).slice(2, 8)
  return `${prefix}-${Date.now().toString(36)}-${random}`
}

function addDays(dateKey: string, days: number): string {
  const date = new Date(`${dateKey}T12:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function nowIso(data: BusinessData, isDemo: boolean): string {
  void data
  return isDemo ? FIXTURE_NOW : new Date().toISOString()
}

function persistPayload(data: BusinessData, isDemo: boolean): Persisted {
  return isDemo ? { version: 2, day: casablancaDateKey(new Date()), data } : { version: 2, data }
}

function persist(data: BusinessData, isDemo: boolean): void {
  const key = isDemo ? DEMO_KEY : BUSINESS_KEY
  void AsyncStorage.setItem(key, JSON.stringify(persistPayload(data, isDemo))).catch(
    () => undefined,
  )
}

async function persistAsync(data: BusinessData, isDemo: boolean): Promise<void> {
  const key = isDemo ? DEMO_KEY : BUSINESS_KEY
  await AsyncStorage.setItem(key, JSON.stringify(persistPayload(data, isDemo))).catch(
    () => undefined,
  )
}

function lineInputsFor(data: BusinessData, lines: readonly CartLine[]): DocumentLineInput[] {
  return lines.flatMap((line, index) => {
    const product = data.products.find((item) => item.id === line.productId)
    if (product === undefined) return []
    const rate = data.business.taxRates.find((item) => item.id === product.taxRateId)
    return [
      {
        id: `line-${index + 1}`,
        unitPrice: product.sellPrice,
        quantityMilli: line.quantityMilli,
        taxRateBasisPoints: data.business.identity.subjectToTva ? (rate?.rateBasisPoints ?? 0) : 0,
        taxMode: saleTaxMode(data),
      },
    ]
  })
}

export function stockMap(data: BusinessData): ReadonlyMap<string, ProductStock> {
  const stocks = applyLedger(data.movements, {
    allowNegativeStock: data.business.allowNegativeStock,
  })
  return new Map(stocks.map((stock) => [stock.productId, stock]))
}

export function productStock(data: BusinessData, productId: string): ProductStock {
  return (
    stockMap(data).get(productId) ?? {
      productId,
      quantityMilli: 0,
      averageCost: centimes(0),
      value: centimes(0),
      negative: false,
    }
  )
}

export function currentNow(data: BusinessData, isDemo: boolean): string {
  return nowIso(data, isDemo)
}

export function lowStockProducts(data: BusinessData): readonly ProductFixture[] {
  const stocks = stockMap(data)
  return data.products.filter((product) => {
    const stock = stocks.get(product.id)?.quantityMilli ?? 0
    return product.active && stock < product.minStockMilli
  })
}

export function expiringProducts(data: BusinessData, now: string): readonly ProductFixture[] {
  const today = casablancaDateKey(now)
  const limit = addDays(today, 30)
  return data.products.filter(
    (product) =>
      product.active &&
      product.expiryDate !== undefined &&
      product.expiryDate >= today &&
      product.expiryDate <= limit,
  )
}

export function salesOnDate(data: BusinessData, dateKey: string): readonly AppSale[] {
  return data.sales.filter((sale) => casablancaDateKey(sale.at) === dateKey)
}

export function customerInvoices(data: BusinessData, customerId: string): readonly AppInvoice[] {
  return data.invoices.filter((invoice) => invoice.customerId === customerId)
}

export function customerBalance(data: BusinessData, customerId: string): Centimes {
  return domainCustomerBalance(customerInvoices(data, customerId))
}

export function invoiceStatus(
  invoice: AppInvoice,
  asOfDate: string,
): 'paid' | 'partial' | 'late' | 'pending' {
  if (invoiceRemaining(invoice) <= 0) return 'paid'
  if (isOverdue(invoice, asOfDate)) return 'late'
  if (invoice.paid > 0) return 'partial'
  return 'pending'
}

export function bestSellers(
  data: BusinessData,
  limit = 5,
): readonly {
  readonly product: ProductFixture
  readonly quantityMilli: number
  readonly revenue: Centimes
}[] {
  const totals = new Map<string, { quantityMilli: number; revenue: number }>()
  for (const sale of data.sales) {
    for (const line of sale.lines) {
      const current = totals.get(line.productId) ?? { quantityMilli: 0, revenue: 0 }
      current.quantityMilli += line.quantityMilli
      current.revenue += Number(line.unitPrice) * (line.quantityMilli / 1000)
      totals.set(line.productId, current)
    }
  }
  return [...totals.entries()]
    .flatMap(([productId, value]) => {
      const product = data.products.find((item) => item.id === productId)
      if (product === undefined) return []
      return [
        {
          product,
          quantityMilli: value.quantityMilli,
          revenue: centimes(Math.round(value.revenue)),
        },
      ]
    })
    .sort((a, b) => b.quantityMilli - a.quantityMilli)
    .slice(0, limit)
}

export function vatSummary(data: BusinessData): readonly {
  readonly rateBasisPoints: number
  readonly net: Centimes
  readonly tax: Centimes
  readonly gross: Centimes
}[] {
  const totals = new Map<number, { net: number; tax: number; gross: number }>()
  for (const sale of data.sales) {
    const computed = computeDocument(
      sale.lines.map((line, index) => {
        const rate = data.business.taxRates.find((item) => item.id === line.taxRateId)
        return {
          id: `${sale.id}-${index}`,
          unitPrice: line.unitPrice,
          quantityMilli: line.quantityMilli,
          taxRateBasisPoints: data.business.identity.subjectToTva
            ? (rate?.rateBasisPoints ?? 0)
            : 0,
          taxMode: line.taxMode,
        }
      }),
    )
    for (const line of computed.lines) {
      const current = totals.get(line.taxRateBasisPoints) ?? { net: 0, tax: 0, gross: 0 }
      current.net += Number(line.net)
      current.tax += Number(line.tax)
      current.gross += Number(line.gross)
      totals.set(line.taxRateBasisPoints, current)
    }
  }
  return [...totals.entries()]
    .map(([rateBasisPoints, value]) => ({
      rateBasisPoints,
      net: centimes(value.net),
      tax: centimes(value.tax),
      gross: centimes(value.gross),
    }))
    .sort((a, b) => b.rateBasisPoints - a.rateBasisPoints)
}

export function openCashSession(data: BusinessData): CashSession | undefined {
  return data.cashSessions.find((session) => session.status === 'open')
}

export function expectedCash(session: CashSession): Centimes {
  return centimes(
    Number(session.openingFloat) +
      Number(session.salesTotal) +
      Number(session.cashIn) -
      Number(session.cashOut),
  )
}

export function parseCsvProducts(text: string): {
  readonly rows: readonly ProductInput[]
  readonly errors: readonly string[]
} {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
  if (lines.length < 2) return { rows: [], errors: ['empty'] }
  const rows: ProductInput[] = []
  const errors: string[] = []
  for (let index = 1; index < lines.length; index += 1) {
    const line = lines[index] ?? ''
    const cells = line.split(',').map((cell) => cell.trim().replace(/^"|"$/g, ''))
    const [
      nameFr,
      nameAr,
      sku,
      barcode,
      categoryId,
      unit,
      buyPrice,
      sellPrice,
      tva,
      minStock,
      initialStock,
    ] = cells
    if (nameFr === undefined || nameFr.length === 0) {
      errors.push(`Ligne ${index + 1}: nom manquant`)
      continue
    }
    const buy = parseAmountToCentimes(buyPrice ?? '')
    const sell = parseAmountToCentimes(sellPrice ?? '')
    if (!buy.ok || !sell.ok) {
      errors.push(`Ligne ${index + 1}: prix invalide`)
      continue
    }
    const unitValue = unit === 'kg' || unit === 'litre' || unit === 'pack' ? unit : 'piece'
    rows.push({
      nameFr,
      nameAr: nameAr ?? nameFr,
      sku: sku ?? '',
      barcodes:
        barcode === undefined || barcode.length === 0 ? [] : barcode.split(';').filter(Boolean),
      categoryId: categoryId === undefined || categoryId.length === 0 ? 'cat-grocery' : categoryId,
      supplierId: '',
      unit: unitValue,
      purchasePrice: buy.value,
      sellPrice: sell.value,
      taxRateId:
        tva === '14'
          ? 'tva14'
          : tva === '10'
            ? 'tva10'
            : tva === '7'
              ? 'tva7'
              : tva === '0'
                ? 'exempt'
                : 'tva20',
      minStockMilli: Math.max(0, Math.round(Number(minStock ?? '0') * 1000)),
      reorderQtyMilli: Math.max(0, Math.round(Number(minStock ?? '0') * 1000)),
      initialStockMilli: Math.max(0, Math.round(Number(initialStock ?? '0') * 1000)),
    })
  }
  return { rows, errors }
}

export const useWorkspace = create<WorkspaceState>((set, get) => {
  function commit(next: BusinessData): void {
    set({ data: next })
    persist(next, get().isDemo)
  }

  function addOutbox(data: BusinessData, type: string, summary: string, at: string): BusinessData {
    return {
      ...data,
      outbox: [...data.outbox, { id: newId('cmd'), type, at, summary, status: 'queued' }],
    }
  }

  return {
    mode: 'loading',
    isDemo: false,
    data: emptyData(),
    initialized: false,
    startTarget: '/home',

    initialize: async () => {
      if (get().initialized) return
      const demoRequested = isDemoUrl()
      if (demoRequested) {
        const stored = parsePersisted(await AsyncStorage.getItem(DEMO_KEY).catch(() => null))
        const today = casablancaDateKey(new Date())
        const data = stored !== null && stored.day === today ? stored.data : demoData()
        set({ mode: 'ready', isDemo: true, data, initialized: true })
        persist(data, true)
        return
      }
      const stored = parsePersisted(await AsyncStorage.getItem(BUSINESS_KEY).catch(() => null))
      if (stored !== null && stored.data.business.name.trim().length > 0) {
        set({ mode: 'ready', isDemo: false, data: stored.data, initialized: true })
        return
      }
      set({
        mode: 'onboarding',
        isDemo: false,
        data: emptyData(),
        initialized: true,
        startTarget: '/home',
      })
    },

    enterDemo: async (target = '/home') => {
      const data = demoData()
      set({ mode: 'ready', isDemo: true, data, initialized: true, startTarget: target })
      await persistAsync(data, true)
    },

    createBusiness: async (input, target = '/home') => {
      const base = emptyData()
      const business: BusinessProfile = {
        ...base.business,
        id: newId('biz'),
        name: input.name.trim(),
        type: input.type,
        identity: { ...base.business.identity, name: input.name.trim() },
        createdAt: new Date().toISOString(),
      }
      let data: BusinessData = { ...base, business }
      if (input.firstProduct !== undefined) {
        const product: ProductFixture = {
          id: newId('p'),
          nameFr: input.firstProduct.nameFr,
          nameAr: input.firstProduct.nameAr,
          sku: input.firstProduct.sku,
          barcodes: input.firstProduct.barcodes,
          categoryId: input.firstProduct.categoryId,
          supplierId: input.firstProduct.supplierId,
          unit: input.firstProduct.unit,
          stockMilli: input.firstProduct.initialStockMilli,
          minStockMilli: input.firstProduct.minStockMilli,
          reorderQtyMilli: input.firstProduct.reorderQtyMilli,
          purchasePrice: input.firstProduct.purchasePrice,
          sellPrice: input.firstProduct.sellPrice,
          taxRateId: input.firstProduct.taxRateId,
          active: true,
          ...(input.firstProduct.expiryDate === undefined
            ? {}
            : { expiryDate: input.firstProduct.expiryDate }),
        }
        const movement: StockMovement = {
          id: newId('mv'),
          productId: product.id,
          at: business.createdAt,
          kind: 'opening',
          quantityMilli: input.firstProduct.initialStockMilli,
          unitCost: input.firstProduct.purchasePrice,
        }
        data = { ...data, products: [product], movements: [movement] }
      }
      set({ mode: 'ready', isDemo: false, data, initialized: true, startTarget: target })
      await persistAsync(data, false)
    },

    completeSale: (input) => {
      const state = get()
      const data = state.data
      if (input.lines.length === 0) return { ok: false, error: 'empty' }
      const at = nowIso(data, state.isDemo)
      const lineInputs = lineInputsFor(data, input.lines)
      if (lineInputs.length !== input.lines.length) return { ok: false, error: 'invalid' }
      const totals = computeDocument(lineInputs)
      const discount = centimes(
        Math.max(0, Math.min(Number(input.discount), Number(totals.totalGross))),
      )
      const total = centimes(Number(totals.totalGross) - Number(discount))
      if (
        input.paymentMethod === 'credit' &&
        (input.customerId === undefined || input.customerId.length === 0)
      ) {
        return { ok: false, error: 'customer' }
      }
      let paid: Centimes = total
      if (input.paymentMethod === 'credit') paid = centimes(0)
      if (input.paymentMethod === 'cash') {
        const received = input.cashReceived ?? total
        if (received < total) return { ok: false, error: 'payment' }
      }
      const saleId = newId('sale')
      const ref = `V-${data.business.nextSaleSeq}`
      const saleLines: SaleLineFixture[] = input.lines.flatMap((line) => {
        const product = data.products.find((item) => item.id === line.productId)
        if (product === undefined) return []
        return [
          {
            productId: product.id,
            quantityMilli: line.quantityMilli,
            unitPrice: product.sellPrice,
            taxMode: saleTaxMode(data),
            taxRateId: product.taxRateId,
          },
        ]
      })
      const sale: AppSale = {
        id: saleId,
        ref,
        customerId: input.customerId ?? 'walk-in',
        at,
        lines: saleLines,
        paymentMethod: input.paymentMethod,
        paid,
        total,
        discount,
        cashier: input.cashier ?? 'Moi',
      }
      const saleMovements: StockMovement[] = saleLines.map((line, index) => ({
        id: `${saleId}-l${index + 1}`,
        productId: line.productId,
        at,
        kind: 'sale',
        quantityMilli: -line.quantityMilli,
        reference: ref,
      }))
      try {
        applyLedger([...data.movements, ...saleMovements], {
          allowNegativeStock: data.business.allowNegativeStock,
        })
      } catch {
        return { ok: false, error: 'negative_stock' }
      }
      let invoice: AppInvoice | undefined
      let invoices = data.invoices
      let nextInvoiceSeq = data.business.nextInvoiceSeq
      if (input.paymentMethod === 'credit' || input.createInvoice === true) {
        const year = Number(casablancaDateKey(at).slice(0, 4))
        const lastThisYear = data.invoices.reduce((max, item) => {
          const match = /-([0-9]{4})-([0-9]+)$/.exec(item.number)
          if (match === null || Number(match[1]) !== year) return max
          return Math.max(max, Number(match[2]))
        }, 0)
        const generated = nextSequence(
          lastThisYear === 0 ? undefined : { year, lastNumber: lastThisYear },
          year,
        )
        nextInvoiceSeq = generated.number
        const numberResult = formatDocumentNumber(
          data.business.invoicePrefix,
          year,
          generated.number,
        )
        if (!numberResult.ok) return { ok: false, error: 'invalid' }
        invoice = {
          id: newId('inv'),
          number: numberResult.value,
          customerId: input.customerId ?? 'walk-in',
          saleId,
          issuedAt: at,
          dueDate: addDays(casablancaDateKey(at), 30),
          total,
          paid: input.paymentMethod === 'credit' ? centimes(0) : total,
          type: 'facture',
          lines: saleLines,
        }
        invoices = [...data.invoices, invoice]
        nextInvoiceSeq += 1
      }
      const cashSessions = data.cashSessions.map((session) => {
        if (session.status !== 'open' || input.paymentMethod !== 'cash') return session
        return {
          ...session,
          salesTotal: centimes(Number(session.salesTotal) + Number(total)),
        }
      })
      let next: BusinessData = {
        ...data,
        business: {
          ...data.business,
          nextSaleSeq: data.business.nextSaleSeq + 1,
          nextInvoiceSeq,
        },
        sales: [...data.sales, sale],
        invoices,
        movements: [...data.movements, ...saleMovements],
        cashSessions,
      }
      next = addOutbox(next, 'sale.create', `${ref} · ${Number(total) / 100} MAD`, at)
      commit(next)
      return invoice === undefined ? { ok: true, sale } : { ok: true, sale, invoice }
    },

    holdTicket: (input) => {
      const state = get()
      const data = state.data
      const ticket: HeldTicket = {
        id: newId('ticket'),
        createdAt: nowIso(data, state.isDemo),
        lines: input.lines.flatMap((line) => {
          const product = data.products.find((item) => item.id === line.productId)
          if (product === undefined) return []
          return [
            {
              productId: product.id,
              quantityMilli: line.quantityMilli,
              unitPrice: product.sellPrice,
              taxMode: saleTaxMode(data),
              taxRateId: product.taxRateId,
            },
          ]
        }),
        discount: input.discount,
        ...(input.customerId === undefined ? {} : { customerId: input.customerId }),
      }
      commit({ ...data, heldTickets: [...data.heldTickets, ticket] })
    },

    resumeTicket: (id) => {
      const state = get()
      const ticket = state.data.heldTickets.find((item) => item.id === id)
      if (ticket === undefined) return undefined
      commit({
        ...state.data,
        heldTickets: state.data.heldTickets.filter((item) => item.id !== id),
      })
      return ticket
    },

    addProduct: (input) => {
      const state = get()
      const data = state.data
      const at = nowIso(data, state.isDemo)
      const product: ProductFixture = {
        id: newId('p'),
        nameFr: input.nameFr,
        nameAr: input.nameAr,
        sku: input.sku,
        barcodes: input.barcodes,
        categoryId: input.categoryId,
        supplierId: input.supplierId,
        unit: input.unit,
        stockMilli: input.initialStockMilli,
        minStockMilli: input.minStockMilli,
        reorderQtyMilli: input.reorderQtyMilli,
        purchasePrice: input.purchasePrice,
        sellPrice: input.sellPrice,
        taxRateId: input.taxRateId,
        active: true,
        ...(input.expiryDate === undefined || input.expiryDate.length === 0
          ? {}
          : { expiryDate: input.expiryDate }),
      }
      const movement: StockMovement = {
        id: newId('mv'),
        productId: product.id,
        at,
        kind: 'opening',
        quantityMilli: input.initialStockMilli,
        unitCost: input.purchasePrice,
      }
      let next: BusinessData = {
        ...data,
        products: [...data.products, product],
        movements: [...data.movements, movement],
      }
      next = addOutbox(next, 'product.create', product.nameFr, at)
      commit(next)
      return product
    },

    updateProduct: (id, patch) => {
      const data = get().data
      const products = data.products.map((product) =>
        product.id === id
          ? {
              ...product,
              ...(patch.nameFr === undefined ? {} : { nameFr: patch.nameFr }),
              ...(patch.nameAr === undefined ? {} : { nameAr: patch.nameAr }),
              ...(patch.sku === undefined ? {} : { sku: patch.sku }),
              ...(patch.barcodes === undefined ? {} : { barcodes: patch.barcodes }),
              ...(patch.categoryId === undefined ? {} : { categoryId: patch.categoryId }),
              ...(patch.supplierId === undefined ? {} : { supplierId: patch.supplierId }),
              ...(patch.unit === undefined ? {} : { unit: patch.unit }),
              ...(patch.purchasePrice === undefined ? {} : { purchasePrice: patch.purchasePrice }),
              ...(patch.sellPrice === undefined ? {} : { sellPrice: patch.sellPrice }),
              ...(patch.taxRateId === undefined ? {} : { taxRateId: patch.taxRateId }),
              ...(patch.minStockMilli === undefined ? {} : { minStockMilli: patch.minStockMilli }),
              ...(patch.reorderQtyMilli === undefined
                ? {}
                : { reorderQtyMilli: patch.reorderQtyMilli }),
              ...(patch.expiryDate === undefined ? {} : { expiryDate: patch.expiryDate }),
            }
          : product,
      )
      commit({ ...data, products })
    },

    adjustStock: (productId, newQuantityMilli, reason) => {
      const state = get()
      const data = state.data
      const current = productStock(data, productId).quantityMilli
      const delta = newQuantityMilli - current
      if (delta === 0) return true
      const at = nowIso(data, state.isDemo)
      const movement: StockMovement = {
        id: newId('mv'),
        productId,
        at,
        kind: 'adjustment',
        quantityMilli: delta,
        reason,
      }
      try {
        applyLedger([...data.movements, movement], {
          allowNegativeStock: data.business.allowNegativeStock,
        })
      } catch {
        return false
      }
      let next: BusinessData = { ...data, movements: [...data.movements, movement] }
      next = addOutbox(next, 'stock.adjust', `${productId} ${delta}`, at)
      commit(next)
      return true
    },

    applyPhysicalCount: (counts) => {
      const state = get()
      const data = state.data
      const at = nowIso(data, state.isDemo)
      const movements: StockMovement[] = []
      for (const [productId, counted] of Object.entries(counts)) {
        const current = productStock(data, productId).quantityMilli
        if (counted === current) continue
        movements.push({
          id: newId('mv'),
          productId,
          at,
          kind: 'count',
          quantityMilli: counted - current,
          reason: 'count',
        })
      }
      if (movements.length === 0) return
      let next: BusinessData = { ...data, movements: [...data.movements, ...movements] }
      next = addOutbox(next, 'stock.count', `${movements.length} ajustements`, at)
      commit(next)
    },

    addCustomer: (input) => {
      const customer: CustomerFixture = {
        id: newId('c'),
        name: input.name,
        city: input.city,
        phone: input.phone,
        creditLimit: input.creditLimit,
        ...(input.ice === undefined || input.ice.length === 0 ? {} : { ice: input.ice }),
      }
      commit({ ...get().data, customers: [...get().data.customers, customer] })
      return customer
    },

    recordPayment: (customerId, amount, method) => {
      const state = get()
      const data = state.data
      if (amount <= 0) return false
      const invoices = customerInvoices(data, customerId)
      const balances: InvoiceBalance[] = invoices.map((invoice) => ({
        id: invoice.id,
        issuedAt: invoice.issuedAt,
        dueDate: invoice.dueDate,
        total: invoice.total,
        paid: invoice.paid,
      }))
      const allocation = allocatePayment(balances, amount)
      const at = nowIso(data, state.isDemo)
      const updatedInvoices = data.invoices.map((invoice) => {
        const updated = allocation.invoices.find((item) => item.id === invoice.id)
        return updated === undefined ? invoice : { ...invoice, paid: updated.paid }
      })
      const payment: PaymentRecord = {
        id: newId('pay'),
        customerId,
        amount,
        method,
        at,
        allocations: allocation.allocations,
      }
      let next: BusinessData = {
        ...data,
        invoices: updatedInvoices,
        payments: [...data.payments, payment],
      }
      next = addOutbox(next, 'payment.create', `${customerId} ${Number(amount) / 100} MAD`, at)
      commit(next)
      return true
    },

    openCashSession: (openingFloat) => {
      const state = get()
      const data = state.data
      if (openCashSession(data) !== undefined) return false
      const session: CashSession = {
        id: newId('cash'),
        openedAt: nowIso(data, state.isDemo),
        openingFloat,
        cashIn: centimes(0),
        cashOut: centimes(0),
        salesTotal: centimes(0),
        status: 'open',
      }
      commit({ ...data, cashSessions: [...data.cashSessions, session] })
      return true
    },

    cashMovement: (kind, amount) => {
      const data = get().data
      const cashSessions = data.cashSessions.map((session) => {
        if (session.status !== 'open') return session
        return kind === 'in'
          ? { ...session, cashIn: centimes(Number(session.cashIn) + Number(amount)) }
          : { ...session, cashOut: centimes(Number(session.cashOut) + Number(amount)) }
      })
      commit({ ...data, cashSessions })
    },

    closeCashSession: (countedCash) => {
      const state = get()
      const data = state.data
      const session = openCashSession(data)
      if (session === undefined) return undefined
      const expected = expectedCash(session)
      const closed: CashSession = {
        ...session,
        status: 'closed',
        closedAt: nowIso(data, state.isDemo),
        countedCash,
        expectedCash: expected,
        difference: centimes(Number(countedCash) - Number(expected)),
      }
      let next: BusinessData = {
        ...data,
        cashSessions: data.cashSessions.map((item) => (item.id === session.id ? closed : item)),
      }
      next = addOutbox(
        next,
        'cash.close',
        `${Number(closed.difference) / 100} MAD`,
        closed.closedAt ?? '',
      )
      commit(next)
      return closed
    },

    updateBusiness: (patch) => {
      const data = get().data
      commit({ ...data, business: { ...data.business, ...patch } })
    },

    updateIdentity: (patch) => {
      const data = get().data
      commit({
        ...data,
        business: {
          ...data.business,
          identity: { ...data.business.identity, ...patch },
        },
      })
    },

    updateTaxRate: (id, rateBasisPoints) => {
      const data = get().data
      const taxRates = data.business.taxRates.map((rate) =>
        rate.id === id ? { ...rate, rateBasisPoints } : rate,
      )
      commit({ ...data, business: { ...data.business, taxRates } })
    },

    importProducts: (inputs) => {
      const state = get()
      let data = state.data
      const at = nowIso(data, state.isDemo)
      const products: ProductFixture[] = []
      const movements: StockMovement[] = []
      for (const input of inputs) {
        const product: ProductFixture = {
          id: newId('p'),
          nameFr: input.nameFr,
          nameAr: input.nameAr,
          sku: input.sku,
          barcodes: input.barcodes,
          categoryId: input.categoryId,
          supplierId: input.supplierId,
          unit: input.unit,
          stockMilli: input.initialStockMilli,
          minStockMilli: input.minStockMilli,
          reorderQtyMilli: input.reorderQtyMilli,
          purchasePrice: input.purchasePrice,
          sellPrice: input.sellPrice,
          taxRateId: input.taxRateId,
          active: true,
          ...(input.expiryDate === undefined || input.expiryDate.length === 0
            ? {}
            : { expiryDate: input.expiryDate }),
        }
        products.push(product)
        movements.push({
          id: newId('mv'),
          productId: product.id,
          at,
          kind: 'opening',
          quantityMilli: input.initialStockMilli,
          unitCost: input.purchasePrice,
        })
      }
      data = {
        ...data,
        products: [...data.products, ...products],
        movements: [...data.movements, ...movements],
      }
      data = addOutbox(data, 'product.import', `${products.length} produits`, at)
      commit(data)
      return products.length
    },

    deleteLocalData: async () => {
      await AsyncStorage.multiRemove([BUSINESS_KEY, DEMO_KEY]).catch(() => undefined)
      set({
        mode: 'onboarding',
        isDemo: false,
        data: emptyData(),
        initialized: true,
        startTarget: '/home',
      })
    },

    exportJson: () =>
      JSON.stringify(
        { version: 2, exportedAt: new Date().toISOString(), data: get().data },
        null,
        2,
      ),

    exportCatalogueCsv: () => {
      const data = get().data
      const stocks = stockMap(data)
      const rows: string[][] = [
        [
          'nameFr',
          'nameAr',
          'sku',
          'barcode',
          'category',
          'unit',
          'buyPrice',
          'sellPrice',
          'tva',
          'minStock',
          'initialStock',
        ],
        ...data.products.map((product) => [
          product.nameFr,
          product.nameAr,
          product.sku,
          product.barcodes.join(';'),
          product.categoryId,
          product.unit,
          String(Number(product.purchasePrice) / 100),
          String(Number(product.sellPrice) / 100),
          String(
            (data.business.taxRates.find((rate) => rate.id === product.taxRateId)
              ?.rateBasisPoints ?? 0) / 100,
          ),
          String(product.minStockMilli / 1000),
          String((stocks.get(product.id)?.quantityMilli ?? 0) / 1000),
        ]),
      ]
      return toCsv(rows)
    },
  }
})
