export * from './env'

export const siteUrl = 'https://managie.ma'
export const contactEmail = 'contact@managie.ma'
export const appPath = '/app'

export const toolSlugs = ['stock', 'sales', 'customers', 'reports'] as const
export type ToolSlug = (typeof toolSlugs)[number]

export const planIds = ['essentiel', 'pro', 'business'] as const
export type PlanId = (typeof planIds)[number]

/** Existing published monthly prices in Moroccan dirhams. */
export const planPrices: Record<PlanId, number> = {
  essentiel: 0,
  pro: 299,
  business: 799,
}
