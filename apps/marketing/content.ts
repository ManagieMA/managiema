import { centimes, type Centimes } from '@managie/domain'
import { formatMoney as formatI18nMoney } from '@managie/i18n'
import {
  customers as fixtureCustomers,
  demoStocks,
  demoSummary,
  FIXTURE_NOW,
  invoices as fixtureInvoices,
  products,
  sales as fixtureSales,
  suppliers as fixtureSuppliers,
} from '@managie/fixtures'

export const locales = ['fr', 'ar', 'en'] as const
export type Locale = (typeof locales)[number]

export const tools = ['stock', 'sales', 'customers', 'reports'] as const
export type ToolSlug = (typeof tools)[number]
export type ToolIcon = 'package' | 'receipt' | 'users' | 'chart'

export function isToolSlug(value: string): value is ToolSlug {
  return (tools as readonly string[]).includes(value)
}

export const toolIcons: Record<ToolSlug, ToolIcon> = {
  stock: 'package',
  sales: 'receipt',
  customers: 'users',
  reports: 'chart',
}

export const planIds = ['essentiel', 'pro', 'business'] as const
export type PlanId = (typeof planIds)[number]

/** Prices from the existing managie.ma offer. Do not change without the owner. */
export const planPrices: Record<PlanId, number> = {
  essentiel: 0,
  pro: 299,
  business: 799,
}

export const featuredPlan: PlanId = 'pro'
export const appHref = '/app?demo=1'
export const siteUrl = 'https://managie.ma'

export const localeInfo: Record<
  Locale,
  { lang: string; dir: 'ltr' | 'rtl'; intl: string; og: string; label: string }
> = {
  fr: { lang: 'fr', dir: 'ltr', intl: 'fr-MA', og: 'fr_MA', label: 'Français' },
  ar: { lang: 'ar', dir: 'rtl', intl: 'ar-MA-u-nu-latn', og: 'ar_MA', label: 'العربية' },
  en: { lang: 'en', dir: 'ltr', intl: 'en-MA', og: 'en_US', label: 'English' },
}

export function isLocale(value: string): value is Locale {
  return (locales as readonly string[]).includes(value)
}

/** Build a path inside a locale, e.g. href('fr', '/tools') -> '/fr/tools'. */
export function href(locale: Locale, path = ''): string {
  const clean = path === '/' ? '' : path
  return `/${locale}${clean}`
}

export function formatNumber(value: number, locale: Locale): string {
  return new Intl.NumberFormat(localeInfo[locale].intl).format(value)
}

export function formatMoney(value: Centimes, locale: Locale): string {
  return formatI18nMoney(locale, value)
}

export { demoSummary }

/** Mockup data derived from the same fixtures and formatter as the app. */
const stockByProduct = new Map(demoStocks.map((stock) => [stock.productId, stock]))

export const sampleStockValue = centimes(demoSummary.totalStockValue)

export const sampleStock = products
  .filter((product) => {
    const stock = stockByProduct.get(product.id)?.quantityMilli ?? 0
    return product.active && stock < product.minStockMilli
  })
  .map((product) => {
    const stock = stockByProduct.get(product.id)?.quantityMilli ?? 0
    return {
      name: product.nameFr,
      qty: Math.round(stock / 1000),
      min: Math.round(product.minStockMilli / 1000),
    }
  })

const productRevenue = new Map<string, number>()
for (const sale of fixtureSales) {
  for (const line of sale.lines) {
    productRevenue.set(
      line.productId,
      (productRevenue.get(line.productId) ?? 0) +
        Math.round((Number(line.unitPrice) * line.quantityMilli) / 1000),
    )
  }
}
const topRevenue = [...productRevenue.entries()]
  .flatMap(([productId, amount]) => {
    const product = products.find((item) => item.id === productId)
    return product === undefined ? [] : [{ name: product.nameFr, amount }]
  })
  .sort((a, b) => b.amount - a.amount)
  .slice(0, 3)
const maxRevenue = Math.max(...topRevenue.map((item) => item.amount), 1)

export const sampleSales = topRevenue.map((item) => ({
  name: item.name,
  pct: Math.round((item.amount / maxRevenue) * 100),
  amount: centimes(item.amount),
}))

const fixtureDate = FIXTURE_NOW.slice(0, 10)
export const sampleInvoices = fixtureInvoices.slice(0, 3).map((invoice) => {
  const remaining = Number(invoice.total) - Number(invoice.paid)
  const status: 'paid' | 'pending' | 'late' =
    remaining <= 0 ? 'paid' : invoice.dueDate < fixtureDate ? 'late' : 'pending'
  return {
    id: invoice.number,
    name: fixtureCustomers.find((customer) => customer.id === invoice.customerId)?.name ?? '',
    total: invoice.total,
    status,
  }
})

export const sampleContacts = [
  ...fixtureCustomers.slice(0, 2).map((customer) => ({
    name: customer.name,
    kind: 'client' as const,
    city: customer.city,
  })),
  ...fixtureSuppliers.slice(0, 2).map((supplier) => ({
    name: supplier.name,
    kind: 'supplier' as const,
    city: supplier.city,
  })),
]
