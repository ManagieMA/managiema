/** Shared public configuration helpers. Only PUBLIC_* values may be read here. */
import { site } from './site.generated'

export interface SiteConfig {
  brand: {
    name: string
    legal_name: string
    tagline_fr: string
    support_email: string
    support_phone: string
    whatsapp: string
    address: string
    support_hours: string
  }
  site_url: string
  app_url: string
  api_url: string
  social: Record<string, { url: string; handle?: string }>
  legal: Record<string, string>
  plans: { id: string; monthly_dh: number }[]
}

export const siteConfig: SiteConfig = site as unknown as SiteConfig

/** Non-empty social profiles only (empty entries are hidden everywhere). */
export function activeSocialLinks(config: SiteConfig = siteConfig): { network: string; url: string; handle?: string }[] {
  return Object.entries(config.social)
    .filter(([, value]) => typeof value.url === 'string' && value.url.trim().length > 0)
    .map(([network, value]) => (value.handle ? { network, url: value.url, handle: value.handle } : { network, url: value.url }))
}

export function normalizeApiUrl(value: string | undefined): string {
  const raw = (value ?? '').trim()
  if (!raw) return 'http://127.0.0.1:8080'
  return raw.replace(/\/+$/, '')
}

/** Type guard: returns true when the key may be exposed to a client bundle. */
export function isPublicKey(name: string): boolean {
  return name.startsWith('PUBLIC_') || name === 'NEXT_PUBLIC_APP_URL' || name === 'EXPO_PUBLIC_API_URL'
}
