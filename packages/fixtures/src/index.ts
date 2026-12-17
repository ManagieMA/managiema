/**
 * The single shared sample dataset: demo tenant, marketing mockups and tests all read
 * the same numbers through the same formatter. Amounts are centimes; quantities are milli-units.
 */
import { centimes, type Centimes } from '@managie/domain'

export type FixtureUnit = 'piece' | 'kg' | 'litre' | 'pack'

export interface FixtureProduct {
  id: string
  nameFr: string
  nameAr: string
  sku: string
  category: string
  unit: FixtureUnit
  purchasePrice: Centimes
  salePrice: Centimes
  taxRateBp: number
  minStockMilli: number
  active: boolean
}

export interface FixtureParty {
  id: string
  name: string
  city: string
  phone: string
}

export interface FixtureSaleLine {
  productId: string
  quantityMilli: number
  unitPrice: Centimes
}

export interface FixtureSale {
  id: string
  number: string
  createdAt: string
  customerId: string | null
  lines: FixtureSaleLine[]
  total: Centimes
}

export interface FixtureInvoice {
  id: string
  number: string
  customerId: string
  issuedAt: string
  dueDate: string
  total: Centimes
  paid: Centimes
}

export const FIXTURE_NOW = '2026-12-17T10:30:00.000Z'

const p = (n: number): Centimes => centimes(n)

export const products: readonly FixtureProduct[] = [
  { id: '019a0000-0000-7000-8000-000000000001', nameFr: 'Lait Centrale 1 L', nameAr: 'حليب سنطرال 1 ل', sku: 'LAIT-1L', category: 'Épicerie', unit: 'piece', purchasePrice: p(950), salePrice: p(1200), taxRateBp: 700, minStockMilli: 24000, active: true },
  { id: '019a0000-0000-7000-8000-000000000002', nameFr: 'Pain complet', nameAr: 'خبز كامل', sku: 'PAIN-C', category: 'Épicerie', unit: 'piece', purchasePrice: p(120), salePrice: p(200), taxRateBp: 700, minStockMilli: 20000, active: true },
  { id: '019a0000-0000-7000-8000-000000000003', nameFr: 'Eau minérale 1,5 L', nameAr: 'ماء معدني 1.5 ل', sku: 'EAU-15', category: 'Boissons', unit: 'piece', purchasePrice: p(350), salePrice: p(500), taxRateBp: 1000, minStockMilli: 36000, active: true },
  { id: '019a0000-0000-7000-8000-000000000004', nameFr: 'Coca-Cola 33 cl', nameAr: 'كوكا كولا 33 سل', sku: 'COCA-33', category: 'Boissons', unit: 'piece', purchasePrice: p(450), salePrice: p(700), taxRateBp: 1000, minStockMilli: 48000, active: true },
  { id: '019a0000-0000-7000-8000-000000000005', nameFr: 'Huile Lesieur 5 L', nameAr: 'زيت ليزيور 5 ل', sku: 'HUILE-5L', category: 'Épicerie', unit: 'piece', purchasePrice: p(7800), salePrice: p(9500), taxRateBp: 2000, minStockMilli: 6000, active: true },
  { id: '019a0000-0000-7000-8000-000000000006', nameFr: 'Sucre granulé 1 kg', nameAr: 'سكر 1 كغ', sku: 'SUCRE-1', category: 'Épicerie', unit: 'kg', purchasePrice: p(850), salePrice: p(1100), taxRateBp: 2000, minStockMilli: 15000, active: true },
  { id: '019a0000-0000-7000-8000-000000000007', nameFr: 'Farine de blé 1 kg', nameAr: 'دقيق 1 كغ', sku: 'FARINE-1', category: 'Épicerie', unit: 'kg', purchasePrice: p(600), salePrice: p(850), taxRateBp: 1000, minStockMilli: 20000, active: true },
  { id: '019a0000-0000-7000-8000-000000000008', nameFr: 'Thé Sultan 200 g', nameAr: 'شاي السلطان 200غ', sku: 'THE-200', category: 'Épicerie', unit: 'piece', purchasePrice: p(2200), salePrice: p(2800), taxRateBp: 2000, minStockMilli: 12000, active: true },
  { id: '019a0000-0000-7000-8000-000000000009', nameFr: 'Savon Tide 400 g', nameAr: 'صابون تايد 400غ', sku: 'TIDE-400', category: 'Entretien', unit: 'piece', purchasePrice: p(1250), salePrice: p(1600), taxRateBp: 2000, minStockMilli: 10000, active: true },
  { id: '019a0000-0000-7000-8000-000000000010', nameFr: 'Javel 1 L', nameAr: 'ماء جافيل 1 ل', sku: 'JAVEL-1', category: 'Entretien', unit: 'piece', purchasePrice: p(450), salePrice: p(700), taxRateBp: 2000, minStockMilli: 12000, active: true },
  { id: '019a0000-0000-7000-8000-000000000011', nameFr: 'Yaourt Danone x4', nameAr: 'ياغورت دانون x4', sku: 'YAOURT-4', category: 'Frais', unit: 'pack', purchasePrice: p(850), salePrice: p(1200), taxRateBp: 700, minStockMilli: 18000, active: true },
  { id: '019a0000-0000-7000-8000-000000000012', nameFr: 'Fromage La Vache Qui Rit 8 parts', nameAr: 'جبن البقرة الضاحكة 8', sku: 'VQR-8', category: 'Frais', unit: 'piece', purchasePrice: p(1450), salePrice: p(1900), taxRateBp: 700, minStockMilli: 12000, active: true },
]

export const demoStocks: readonly { productId: string; quantityMilli: number }[] = [
  { productId: products[0]!.id, quantityMilli: 18000 },
  { productId: products[1]!.id, quantityMilli: 12000 },
  { productId: products[2]!.id, quantityMilli: 60000 },
  { productId: products[3]!.id, quantityMilli: 36000 },
  { productId: products[4]!.id, quantityMilli: 4000 },
  { productId: products[5]!.id, quantityMilli: 25000 },
  { productId: products[6]!.id, quantityMilli: 9000 },
  { productId: products[7]!.id, quantityMilli: 6000 },
  { productId: products[8]!.id, quantityMilli: 8000 },
  { productId: products[9]!.id, quantityMilli: 14000 },
  { productId: products[10]!.id, quantityMilli: 20000 },
  { productId: products[11]!.id, quantityMilli: 10000 },
]

export const customers: readonly FixtureParty[] = [
  { id: '019a0000-0000-7000-8000-000000000101', name: 'Café Atlas', city: 'Casablanca', phone: '+212522100001' },
  { id: '019a0000-0000-7000-8000-000000000102', name: 'Épicerie Al Baraka', city: 'Rabat', phone: '+212537100002' },
  { id: '019a0000-0000-7000-8000-000000000103', name: 'Fatima Zahra (ardoise)', city: 'Casablanca', phone: '+212661100003' },
  { id: '019a0000-0000-7000-8000-000000000104', name: 'Snack Oasis', city: 'Marrakech', phone: '+212524100004' },
]

export const suppliers: readonly FixtureParty[] = [
  { id: '019a0000-0000-7000-8000-000000000201', name: 'Centrale Laitière', city: 'Casablanca', phone: '+212522200001' },
  { id: '019a0000-0000-7000-8000-000000000202', name: 'Lesieur Cristal', city: 'Casablanca', phone: '+212522200002' },
  { id: '019a0000-0000-7000-8000-000000000203', name: 'Distribo Nord', city: 'Tanger', phone: '+212539200003' },
]

const sale = (id: string, number: string, createdAt: string, customerId: string | null, lines: FixtureSaleLine[], total: number): FixtureSale => ({
  id,
  number,
  createdAt,
  customerId,
  lines,
  total: p(total),
})

export const sales: readonly FixtureSale[] = [
  sale('019a0000-0000-7000-8000-000000000301', 'TCK-2026-0001', '2026-12-17T09:12:00.000Z', null, [
    { productId: products[0]!.id, quantityMilli: 4000, unitPrice: p(1200) },
    { productId: products[1]!.id, quantityMilli: 6000, unitPrice: p(200) },
    { productId: products[2]!.id, quantityMilli: 6000, unitPrice: p(500) },
  ], 9000),
  sale('019a0000-0000-7000-8000-000000000302', 'TCK-2026-0002', '2026-12-17T10:05:00.000Z', customers[2]!.id, [
    { productId: products[3]!.id, quantityMilli: 6000, unitPrice: p(700) },
    { productId: products[7]!.id, quantityMilli: 2000, unitPrice: p(2800) },
  ], 9800),
  sale('019a0000-0000-7000-8000-000000000303', 'TCK-2026-0003', '2026-12-16T16:40:00.000Z', null, [
    { productId: products[4]!.id, quantityMilli: 2000, unitPrice: p(9500) },
    { productId: products[5]!.id, quantityMilli: 3000, unitPrice: p(1100) },
  ], 22300),
]

export const invoices: readonly FixtureInvoice[] = [
  { id: '019a0000-0000-7000-8000-000000000401', number: 'FA-2026-0001', customerId: customers[0]!.id, issuedAt: '2026-12-15T11:00:00.000Z', dueDate: '2026-12-30', total: p(124000), paid: p(40000) },
  { id: '019a0000-0000-7000-8000-000000000402', number: 'FA-2026-0002', customerId: customers[1]!.id, issuedAt: '2026-12-01T09:30:00.000Z', dueDate: '2026-12-15', total: p(86500), paid: p(86500) },
  { id: '019a0000-0000-7000-8000-000000000403', number: 'FA-2026-0003', customerId: customers[3]!.id, issuedAt: '2026-11-28T15:15:00.000Z', dueDate: '2026-12-10', total: p(43200), paid: p(12000) },
]

const totalStockValue = demoStocks.reduce((sum, stock) => {
  const product = products.find((item) => item.id === stock.productId)
  if (!product) return sum
  return sum + Math.round((Number(product.purchasePrice) * stock.quantityMilli) / 1000)
}, 0)

export const demoSummary = {
  totalStockValue,
  todaySalesCount: sales.filter((item) => item.createdAt.startsWith(FIXTURE_NOW.slice(0, 10))).length,
  productCount: products.length,
  lowStockCount: products.filter((product) => (demoStocks.find((s) => s.productId === product.id)?.quantityMilli ?? 0) < product.minStockMilli).length,
}
