import {
  applyLedger,
  centimes,
  computeDocument,
  formatDocumentNumber,
  isValidIce,
  type Centimes,
  type DocumentLineInput,
  type StockMovement,
  type TaxRate,
} from '@managie/domain'

/** Canonical dates are ISO UTC strings. The business timezone is Africa/Casablanca. */
export const FIXTURE_NOW = '2026-12-16T10:48:00.000Z'

export interface CategoryFixture {
  readonly id: string
  readonly nameFr: string
  readonly nameAr: string
}

export interface SupplierFixture {
  readonly id: string
  readonly name: string
  readonly city: string
  readonly phone: string
  readonly email: string
}

export interface ProductFixture {
  readonly id: string
  readonly nameFr: string
  readonly nameAr: string
  readonly sku: string
  readonly barcodes: readonly string[]
  readonly categoryId: string
  readonly supplierId: string
  readonly unit: 'piece' | 'kg' | 'litre' | 'pack'
  readonly stockMilli: number
  readonly minStockMilli: number
  readonly reorderQtyMilli: number
  readonly purchasePrice: Centimes
  readonly sellPrice: Centimes
  readonly taxRateId: string
  readonly active: boolean
  readonly expiryDate?: string
}

export interface CustomerFixture {
  readonly id: string
  readonly name: string
  readonly city: string
  readonly phone: string
  readonly ice?: string
  readonly creditLimit: Centimes
}

export interface SaleLineFixture {
  readonly productId: string
  readonly quantityMilli: number
  readonly unitPrice: Centimes
  readonly taxMode: 'ttc' | 'ht'
  readonly taxRateId: string
}

export interface SaleFixture {
  readonly id: string
  readonly ref: string
  readonly customerId: string
  readonly at: string
  readonly lines: readonly SaleLineFixture[]
  readonly paymentMethod: 'cash' | 'card' | 'credit' | 'cheque' | 'transfer'
  readonly paid: Centimes
}

export interface InvoiceFixture {
  readonly id: string
  readonly number: string
  readonly customerId: string
  readonly saleId?: string
  readonly issuedAt: string
  readonly dueDate: string
  readonly total: Centimes
  readonly paid: Centimes
  readonly type: 'facture' | 'avoir' | 'devis'
}

export interface TaxRateFixture extends TaxRate {}

export const taxRates: readonly TaxRateFixture[] = [
  { id: 'tva20', label: 'TVA 20 %', rateBasisPoints: 2000, effectiveFrom: '2000-01-01' },
  { id: 'tva14', label: 'TVA 14 %', rateBasisPoints: 1400, effectiveFrom: '2000-01-01' },
  { id: 'tva10', label: 'TVA 10 %', rateBasisPoints: 1000, effectiveFrom: '2000-01-01' },
  { id: 'tva7', label: 'TVA 7 %', rateBasisPoints: 700, effectiveFrom: '2000-01-01' },
  { id: 'exempt', label: 'Exonéré', rateBasisPoints: 0, effectiveFrom: '2000-01-01', exempt: true },
]

export const categories: readonly CategoryFixture[] = [
  { id: 'cat-grocery', nameFr: 'Épicerie', nameAr: 'مواد غذائية' },
  { id: 'cat-drinks', nameFr: 'Boissons', nameAr: 'مشروبات' },
  { id: 'cat-fresh', nameFr: 'Frais', nameAr: 'طازج' },
  { id: 'cat-cleaning', nameFr: 'Entretien', nameAr: 'منظفات' },
]

export const suppliers: readonly SupplierFixture[] = [
  {
    id: 'f1',
    name: 'Lesieur Maroc',
    city: 'Casablanca',
    phone: '+212522345678',
    email: 'contact@lesieur.example',
  },
  {
    id: 'f2',
    name: 'Centrale Danone',
    city: 'Salé',
    phone: '+212537881230',
    email: 'contact@centrale.example',
  },
  {
    id: 'f3',
    name: 'Cosumar',
    city: 'Casablanca',
    phone: '+212522901122',
    email: 'contact@cosumar.example',
  },
  {
    id: 'f4',
    name: 'Sidi Ali',
    city: 'Fès',
    phone: '+212535624409',
    email: 'contact@sidi-ali.example',
  },
  {
    id: 'f5',
    name: 'P&G Maroc',
    city: 'Mohammedia',
    phone: '+212523401855',
    email: 'contact@pg.example',
  },
]

export const products: readonly ProductFixture[] = [
  {
    id: 'p1',
    nameFr: 'Huile de table Lesieur 5L',
    nameAr: 'زيت المائدة ليزيور 5 لتر',
    sku: 'LES-5L',
    barcodes: ['6111001000018'],
    categoryId: 'cat-grocery',
    supplierId: 'f1',
    unit: 'piece',
    stockMilli: 18_000,
    minStockMilli: 24_000,
    reorderQtyMilli: 24_000,
    purchasePrice: centimes(7400),
    sellPrice: centimes(8900),
    taxRateId: 'tva20',
    active: true,
    expiryDate: '2027-06-30',
  },
  {
    id: 'p2',
    nameFr: 'Farine Marion 10kg',
    nameAr: 'دقيق ماريون 10 كغ',
    sku: 'MAR-10K',
    barcodes: ['6111001000025'],
    categoryId: 'cat-grocery',
    supplierId: 'f2',
    unit: 'piece',
    stockMilli: 42_000,
    minStockMilli: 20_000,
    reorderQtyMilli: 20_000,
    purchasePrice: centimes(6500),
    sellPrice: centimes(7800),
    taxRateId: 'tva20',
    active: true,
    expiryDate: '2027-03-31',
  },
  {
    id: 'p3',
    nameFr: 'Sucre Cosumar 1kg',
    nameAr: 'سكر كوسومار 1 كغ',
    sku: 'COS-1K',
    barcodes: ['6111001000032'],
    categoryId: 'cat-grocery',
    supplierId: 'f3',
    unit: 'piece',
    stockMilli: 6_000,
    minStockMilli: 30_000,
    reorderQtyMilli: 30_000,
    purchasePrice: centimes(750),
    sellPrice: centimes(950),
    taxRateId: 'tva20',
    active: true,
    expiryDate: '2027-12-31',
  },
  {
    id: 'p4',
    nameFr: 'Thé Sultan 200g',
    nameAr: 'شاي سلطان 200 غ',
    sku: 'SUL-200',
    barcodes: ['6111001000049'],
    categoryId: 'cat-drinks',
    supplierId: 'f1',
    unit: 'piece',
    stockMilli: 96_000,
    minStockMilli: 40_000,
    reorderQtyMilli: 40_000,
    purchasePrice: centimes(1900),
    sellPrice: centimes(2400),
    taxRateId: 'tva20',
    active: true,
  },
  {
    id: 'p5',
    nameFr: 'Lait Centrale 1L',
    nameAr: 'حليب سنطرال 1 لتر',
    sku: 'CEN-1L',
    barcodes: ['6111001000056'],
    categoryId: 'cat-fresh',
    supplierId: 'f2',
    unit: 'piece',
    stockMilli: 34_000,
    minStockMilli: 48_000,
    reorderQtyMilli: 48_000,
    purchasePrice: centimes(650),
    sellPrice: centimes(800),
    taxRateId: 'tva20',
    active: true,
    expiryDate: '2026-12-25',
  },
  {
    id: 'p6',
    nameFr: 'Coca-Cola 1.5L',
    nameAr: 'كوكا كولا 1.5 لتر',
    sku: 'COC-15L',
    barcodes: ['6111001000063'],
    categoryId: 'cat-drinks',
    supplierId: 'f1',
    unit: 'piece',
    stockMilli: 120_000,
    minStockMilli: 60_000,
    reorderQtyMilli: 60_000,
    purchasePrice: centimes(850),
    sellPrice: centimes(1100),
    taxRateId: 'tva20',
    active: true,
    expiryDate: '2027-08-31',
  },
  {
    id: 'p7',
    nameFr: 'Eau Sidi Ali 1.5L (x6)',
    nameAr: 'ماء سيدي علي 1.5 لتر (6)',
    sku: 'SID-6P',
    barcodes: ['6111001000070'],
    categoryId: 'cat-drinks',
    supplierId: 'f4',
    unit: 'pack',
    stockMilli: 8_000,
    minStockMilli: 25_000,
    reorderQtyMilli: 25_000,
    purchasePrice: centimes(2800),
    sellPrice: centimes(3400),
    taxRateId: 'tva20',
    active: true,
  },
  {
    id: 'p8',
    nameFr: 'Café Dubois 250g',
    nameAr: 'قهوة دوبوا 250 غ',
    sku: 'DUB-250',
    barcodes: ['6111001000087'],
    categoryId: 'cat-grocery',
    supplierId: 'f1',
    unit: 'piece',
    stockMilli: 27_000,
    minStockMilli: 20_000,
    reorderQtyMilli: 20_000,
    purchasePrice: centimes(3600),
    sellPrice: centimes(4600),
    taxRateId: 'tva20',
    active: true,
  },
  {
    id: 'p9',
    nameFr: 'Riz Tanit 1kg',
    nameAr: 'أرز تانيت 1 كغ',
    sku: 'TAN-1K',
    barcodes: ['6111001000094'],
    categoryId: 'cat-grocery',
    supplierId: 'f2',
    unit: 'piece',
    stockMilli: 65_000,
    minStockMilli: 30_000,
    reorderQtyMilli: 30_000,
    purchasePrice: centimes(1100),
    sellPrice: centimes(1400),
    taxRateId: 'tva20',
    active: true,
  },
  {
    id: 'p10',
    nameFr: 'Lessive Tide 2kg',
    nameAr: 'مسحوق تايد 2 كغ',
    sku: 'TID-2K',
    barcodes: ['6111001000100'],
    categoryId: 'cat-cleaning',
    supplierId: 'f5',
    unit: 'piece',
    stockMilli: 12_000,
    minStockMilli: 18_000,
    reorderQtyMilli: 18_000,
    purchasePrice: centimes(2400),
    sellPrice: centimes(3200),
    taxRateId: 'tva20',
    active: true,
  },
  {
    id: 'p11',
    nameFr: 'Couscous Dari 1kg',
    nameAr: 'كسكس داري 1 كغ',
    sku: 'DAR-1K',
    barcodes: ['6111001000117'],
    categoryId: 'cat-grocery',
    supplierId: 'f1',
    unit: 'piece',
    stockMilli: 54_000,
    minStockMilli: 25_000,
    reorderQtyMilli: 25_000,
    purchasePrice: centimes(900),
    sellPrice: centimes(1200),
    taxRateId: 'tva20',
    active: true,
  },
  {
    id: 'p12',
    nameFr: 'Yaourt Jaouda x8',
    nameAr: 'ياغورت جودة x8',
    sku: 'JAO-8P',
    barcodes: ['6111001000124'],
    categoryId: 'cat-fresh',
    supplierId: 'f2',
    unit: 'pack',
    stockMilli: 4_000,
    minStockMilli: 15_000,
    reorderQtyMilli: 15_000,
    purchasePrice: centimes(1400),
    sellPrice: centimes(1900),
    taxRateId: 'tva20',
    active: true,
    expiryDate: '2026-12-20',
  },
]

export const customers: readonly CustomerFixture[] = [
  {
    id: 'c1',
    name: 'Épicerie Al Baraka',
    city: 'Casablanca',
    phone: '+212661247890',
    creditLimit: centimes(2_000_000),
  },
  {
    id: 'c2',
    name: 'Supérette Nour',
    city: 'Rabat',
    phone: '+212612456321',
    ice: '001234567000089',
    creditLimit: centimes(1_500_000),
  },
  {
    id: 'c3',
    name: 'Café Atlas',
    city: 'Marrakech',
    phone: '+212677093312',
    creditLimit: centimes(1_000_000),
  },
  {
    id: 'c4',
    name: 'Marché Central',
    city: 'Fès',
    phone: '+212655871044',
    creditLimit: centimes(800_000),
  },
]

function saleLine(productId: string, quantityMilli: number): SaleLineFixture {
  const product = products.find((item) => item.id === productId)
  if (product === undefined) throw new Error(`Unknown fixture product: ${productId}`)
  return {
    productId,
    quantityMilli,
    unitPrice: product.sellPrice,
    taxMode: 'ttc',
    taxRateId: product.taxRateId,
  }
}

function sale(
  id: string,
  ref: string,
  customerId: string,
  at: string,
  paymentMethod: SaleFixture['paymentMethod'],
  paid: Centimes,
  lines: readonly SaleLineFixture[],
): SaleFixture {
  return { id, ref, customerId, at, lines, paymentMethod, paid }
}

export const sales: readonly SaleFixture[] = [
  sale('s1', 'V-1042', 'c1', '2026-12-16T10:48:00.000Z', 'cash', centimes(184000), [
    saleLine('p1', 20_000),
    saleLine('p3', 4_000),
    saleLine('p5', 1_000),
    saleLine('p9', 1_000),
  ]),
  sale('s2', 'V-1041', 'c3', '2026-12-16T09:32:00.000Z', 'card', centimes(62000), [
    saleLine('p1', 6_000),
    saleLine('p2', 1_000),
    saleLine('p5', 1_000),
  ]),
  sale('s3', 'V-1040', 'c2', '2026-12-15T17:10:00.000Z', 'credit', centimes(0), [
    saleLine('p1', 35_000),
    saleLine('p6', 1_000),
    saleLine('p9', 1_000),
  ]),
  sale('s4', 'V-1039', 'c4', '2026-12-15T15:02:00.000Z', 'cash', centimes(98000), [
    saleLine('p1', 10_000),
    saleLine('p2', 1_000),
    saleLine('p11', 1_000),
  ]),
]

export function saleLineInputs(saleFixture: SaleFixture): readonly DocumentLineInput[] {
  return saleFixture.lines.map((line, index) => {
    const product = products.find((item) => item.id === line.productId)
    const rate = taxRates.find((item) => item.id === line.taxRateId)
    if (product === undefined || rate === undefined) {
      throw new Error(`Invalid fixture line for ${saleFixture.id}`)
    }
    return {
      id: `${saleFixture.id}-l${index + 1}`,
      unitPrice: line.unitPrice,
      quantityMilli: line.quantityMilli,
      taxRateBasisPoints: rate.rateBasisPoints,
      taxMode: line.taxMode,
    }
  })
}

export function saleTotal(saleFixture: SaleFixture): Centimes {
  return computeDocument(saleLineInputs(saleFixture)).totalGross
}

export function saleItemCount(saleFixture: SaleFixture): number {
  return saleFixture.lines.reduce((sum, line) => sum + line.quantityMilli, 0) / 1000
}

export const invoices: readonly InvoiceFixture[] = [
  {
    id: 'i1',
    number: 'FA-2026-0001',
    customerId: 'c2',
    saleId: 's3',
    issuedAt: '2026-12-15T17:10:00.000Z',
    dueDate: '2026-12-20',
    total: saleTotal(sales[2]!),
    paid: centimes(0),
    type: 'facture',
  },
  {
    id: 'i2',
    number: 'FA-2026-0002',
    customerId: 'c1',
    saleId: 's1',
    issuedAt: '2026-12-16T10:48:00.000Z',
    dueDate: '2026-12-18',
    total: saleTotal(sales[0]!),
    paid: saleTotal(sales[0]!),
    type: 'facture',
  },
  {
    id: 'i3',
    number: 'FA-2026-0003',
    customerId: 'c3',
    saleId: 's2',
    issuedAt: '2026-12-10T09:32:00.000Z',
    dueDate: '2026-12-10',
    total: saleTotal(sales[1]!),
    paid: centimes(0),
    type: 'facture',
  },
  {
    id: 'i4',
    number: 'FA-2026-0004',
    customerId: 'c4',
    saleId: 's4',
    issuedAt: '2026-12-15T15:02:00.000Z',
    dueDate: '2026-12-05',
    total: saleTotal(sales[3]!),
    paid: saleTotal(sales[3]!),
    type: 'facture',
  },
]

/** Opening stock is current stock plus the quantities already sold in the fixtures. */
export const openingMovements: readonly StockMovement[] = products.map((product) => {
  const soldMilli = sales.reduce(
    (sum, saleFixture) =>
      sum +
      saleFixture.lines
        .filter((line) => line.productId === product.id)
        .reduce((lineSum, line) => lineSum + line.quantityMilli, 0),
    0,
  )
  return {
    id: `open-${product.id}`,
    productId: product.id,
    at: '2026-12-01T08:00:00.000Z',
    kind: 'opening' as const,
    quantityMilli: product.stockMilli + soldMilli,
    unitCost: product.purchasePrice,
  }
})

export const saleMovements: readonly StockMovement[] = sales.flatMap((saleFixture) =>
  saleFixture.lines.map((line, index) => ({
    id: `sale-${saleFixture.id}-l${index + 1}`,
    productId: line.productId,
    at: saleFixture.at,
    kind: 'sale' as const,
    quantityMilli: -line.quantityMilli,
    reference: saleFixture.ref,
  })),
)

export const movements: readonly StockMovement[] = [...openingMovements, ...saleMovements]

export const demoStocks = applyLedger(movements)

export const businessIdentity = {
  name: 'Épicerie Al Baraka',
  legalForm: 'SARL',
  capital: '100 000 DH',
  address: '12, rue de la Liberté, Quartier Maarif',
  city: 'Casablanca',
  ice: '001234567000089',
  ifNumber: '12345678',
  rc: '123456',
  rcTribunal: 'Casablanca',
  patente: '12345678',
  cnss: '1234567',
  rib: '011780000012345678901234',
  phone: '+212522123456',
  email: 'contact@albaraka.example',
  subjectToTva: true,
} as const

export const demoBusiness = {
  id: 'demo-business',
  name: businessIdentity.name,
  identity: businessIdentity,
  currency: 'MAD',
  taxRates,
  defaultTaxMode: 'ttc' as const,
  allowNegativeStock: true,
  legalIceValid: isValidIce(businessIdentity.ice),
}

export const demoDocumentNumbers = {
  devis: formatDocumentNumber('DV', 2026, 1),
  commande: formatDocumentNumber('BC', 2026, 1),
  bl: formatDocumentNumber('BL', 2026, 1),
  facture: formatDocumentNumber('FA', 2026, 4),
  avoir: formatDocumentNumber('AV', 2026, 1),
  ticket: formatDocumentNumber('TK', 2026, 1),
} as const

export const demoSettings = {
  locale: 'fr' as const,
  theme: 'light' as const,
  defaultTaxMode: 'ttc' as const,
  allowNegativeStock: true,
  lowStockNotifications: true,
  dailySummary: false,
  overdueInvoiceNotifications: true,
  invoicePrefix: 'FA',
  creditEnabled: true,
  cashSessionRequired: true,
}

export const demoSummary = {
  productCount: products.length,
  lowStockCount: products.filter((product) => product.stockMilli < product.minStockMilli).length,
  totalStockValue: demoStocks.reduce((sum, stock) => sum + Number(stock.value), 0),
  todaySalesCount: sales.filter((saleFixture) => saleFixture.at.startsWith('2026-12-16')).length,
  todaySalesTotal: sales
    .filter((saleFixture) => saleFixture.at.startsWith('2026-12-16'))
    .reduce((sum, saleFixture) => sum + Number(saleTotal(saleFixture)), 0),
} as const
