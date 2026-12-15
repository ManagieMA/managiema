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
export const appHref = '/app'
export const siteUrl = 'https://managie.ma'

export const localeInfo: Record<
  Locale,
  { lang: string; dir: 'ltr' | 'rtl'; intl: string; og: string; label: string }
> = {
  fr: { lang: 'fr', dir: 'ltr', intl: 'fr-MA', og: 'fr_MA', label: 'Français' },
  ar: { lang: 'ar', dir: 'rtl', intl: 'ar-MA-u-nu-latn', og: 'ar_MA', label: 'العربية' },
  en: { lang: 'en', dir: 'ltr', intl: 'en', og: 'en_US', label: 'English' },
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

export function formatMoney(value: number, locale: Locale): string {
  return formatNumber(value, locale)
}

/** Sample dashboard data. Always labelled as sample data in the UI. */
export const sampleStockValue = 12363
export const sampleStock = [
  { name: 'Sucre Cosumar 1kg', qty: 6, min: 12 },
  { name: 'Yaourt Jaouda x8', qty: 9, min: 15 },
  { name: 'Eau Sidi Ali 1.5L', qty: 14, min: 24 },
  { name: 'Thé Sultan 200g', qty: 18, min: 20 },
]
export const sampleSales = [
  { name: 'Coca-Cola 1.5L', pct: 92, amount: 4120 },
  { name: 'Thé Sultan 200g', pct: 73, amount: 3260 },
  { name: 'Farine Marion 10kg', pct: 58, amount: 2590 },
]
export const sampleInvoices = [
  { id: '1042', name: 'Épicerie Atlas', total: 1240, status: 'paid' as const },
  { id: '1041', name: 'Café Nour', total: 560, status: 'pending' as const },
  { id: '1040', name: 'Bazar Al Manar', total: 890, status: 'late' as const },
]
export const sampleContacts = [
  { name: 'Épicerie Atlas', kind: 'client' as const, city: 'Casablanca' },
  { name: 'Café Nour', kind: 'client' as const, city: 'Rabat' },
  { name: 'Distributeur Anfa', kind: 'supplier' as const, city: 'Casablanca' },
  { name: 'Bazar Al Manar', kind: 'client' as const, city: 'Marrakech' },
]
