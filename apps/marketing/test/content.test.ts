/// <reference types="bun" />
import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import ar from '../messages/ar'
import en from '../messages/en'
import fr from '../messages/fr'
import type { Messages } from '../lib/messages'

const root = join(import.meta.dir, '../../..')
const read = (rel: string) => readFileSync(join(root, rel), 'utf8')
const all: Record<string, Messages> = { fr, en, ar }

describe('marketing legal and pricing copy', () => {
  it.each(Object.entries(all))('%s legal copy describes the hosted PostgreSQL service truthfully', (_locale, messages) => {
    const privacy = messages.legal.privacy.sections.map((section) => `${section.title} ${section.body}`).join('\n')
    const terms = messages.legal.terms.sections.map((section) => `${section.title} ${section.body}`).join('\n')
    expect(privacy).toContain('PostgreSQL')
    expect(privacy).toContain('sessionStorage')
    expect(privacy).toContain('contact@managie.ma')
    const combined = `${privacy}\n${terms}`
    expect(combined).not.toMatch(/aucune donnée n['’]est (stockée|envoyée)|no data is (stored|sent)|local storage on your browser or device/i)
    expect(combined).not.toMatch(/aucun serveur|no server|بدون خادم/i)
  })

  it.each(Object.entries(all))('%s pricing feature matrix matches what the app currently enforces', (_locale, messages) => {
    const pricing = messages.pricing
    for (const row of pricing.compareRows) {
      expect(new Set(row.values).size).toBe(1)
    }
    expect(pricing.compareRows.some((row) => row.label.toLowerCase().includes('multi'))).toBe(false)
    expect(pricing.compareNote).toMatch(/pas encore appliquées|not enforced yet|لم تُطبَّق بعد/)
    expect(messages.billing.note).toMatch(/pas encore appliquées|not enforced yet|لم تُطبَّق بعد/)
    for (const plan of Object.values(messages.plans.items)) {
      expect(plan.features.length).toBeGreaterThanOrEqual(5)
    }
  })

  it.each(Object.entries(all))('%s about page does not publish empty legal identity fields', (_locale, messages) => {
    for (const item of messages.about.info) {
      expect(item.label.trim().length).toBeGreaterThan(0)
      expect(item.value.trim().length).toBeGreaterThan(0)
    }
  })
})

describe('marketing assets avoid third-party font/icon CDNs', () => {
  it('uses inline SVG icons and local fonts only', () => {
    const layout = read('apps/marketing/app/[locale]/layout.tsx')
    const icons = read('apps/marketing/components/Icons.tsx')
    const proxy = read('apps/marketing/proxy.ts')
    const css = read('apps/marketing/styles/globals.css')
    const headers = read('infra/cloudflare/marketing/_headers')
    expect(layout).not.toMatch(/fonts\.googleapis\.com|fonts\.gstatic\.com|Material\+Symbols/)
    expect(icons).not.toContain('material-symbols-rounded')
    expect(css).not.toContain('material-symbols-rounded')
    expect(proxy).not.toMatch(/fonts\.googleapis\.com|fonts\.gstatic\.com/)
    expect(headers).not.toMatch(/fonts\.googleapis\.com|fonts\.gstatic\.com/)
    expect(proxy).toContain('font-src \'self\' data:')
    expect(headers).toContain('font-src \'self\' data:')
  })

  it('marketing demo CTA redirects to the web demo entry query', () => {
    const nextConfig = read('apps/marketing/next.config.ts')
    expect(nextConfig).toContain('/home?demo=1')
    expect(read('apps/web/src/lib/demo.ts')).toContain("DEMO_QUERY_VALUE = '1'")
    expect(read('apps/web/src/app/router.tsx')).toContain('/app')
  })
})
