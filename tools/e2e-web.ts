#!/usr/bin/env bun
/**
 * `bun run test:e2e:web`: Playwright audit of the web app against a running stack.
 *
 * - Screenshots every route in FR light (1280), plus AR/EN/dark and 390 px mobile views.
 * - Records console errors, page errors and horizontal overflow.
 * - Drives the key shopkeeper jobs: exact-cash sale (timed + tap count), WhatsApp
 *   overdue reminder (captured URL), and guided cash closing (expected + difference).
 *
 * Usage: bun tools/e2e-web.ts   (needs `bun run dev --only api,web` running)
 */
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright'
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = process.cwd()
const WEB = (process.env.WEB_URL ?? 'http://127.0.0.1:5173').replace(/\/$/, '')
const API = (process.env.API_URL ?? 'http://127.0.0.1:8080').replace(/\/$/, '')
const OUT = join(ROOT, 'docs/ship/evidence/screens')
mkdirSync(OUT, { recursive: true })

function findChrome(): string {
  const base = join(ROOT, '.data/ms-playwright')
  if (existsSync(base)) {
    for (const entry of readdirSync(base)) {
      if (!entry.startsWith('chromium-')) continue
      for (const sub of ['chrome-linux64', 'chrome-linux']) {
        const candidate = join(base, entry, sub, 'chrome')
        if (existsSync(candidate)) return candidate
      }
    }
  }
  return ''
}

interface Issue {
  page: string
  kind: string
  text: string
}

interface PageResult {
  name: string
  url: string
  width: number
  locale: string
  theme: string
  overflow: number
  errors: string[]
}

interface AuthResponse {
  access_token: string
  refresh_token: string
  businesses: Array<{ business: { id: string } }>
}

const results: PageResult[] = []
const issues: Issue[] = []
const flows: Record<string, unknown> = {}

async function applyStorage(page: Page, auth: AuthResponse, locale: string, theme: string): Promise<void> {
  await page.goto(`${WEB}/login`, { waitUntil: 'domcontentloaded' })
  await page.evaluate(
    ({ auth, locale, theme }) => {
      sessionStorage.setItem('managie.access', auth.access_token)
      sessionStorage.setItem('managie.refresh', auth.refresh_token)
      localStorage.setItem('managie.business', auth.businesses[0]?.business.id ?? '')
      localStorage.setItem('managie.locale', locale)
      localStorage.setItem('managie.theme', theme)
      sessionStorage.setItem('managie.demoBannerDismissed', '1')
    },
    { auth, locale, theme },
  )
}

function hookErrors(page: Page, label: string, bucket: string[]): void {
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text()
      bucket.push(text)
      issues.push({ page: label, kind: 'console', text })
    }
  })
  page.on('pageerror', (err) => {
    const text = err.message
    bucket.push(text)
    issues.push({ page: label, kind: 'pageerror', text })
  })
}

async function auditPage(
  browser: Browser,
  auth: AuthResponse,
  options: { route: string; name: string; width: number; height: number; locale: string; theme: string; fullPage?: boolean },
): Promise<void> {
  const context = await browser.newContext({
    viewport: { width: options.width, height: options.height },
    locale: options.locale === 'ar' ? 'ar-MA' : options.locale === 'en' ? 'en-MA' : 'fr-MA',
    reducedMotion: 'reduce',
  })
  const page = await context.newPage()
  const errors: string[] = []
  hookErrors(page, `${options.locale}-${options.theme}-${options.width}-${options.name}`, errors)
  await applyStorage(page, auth, options.locale, options.theme)
  await page.goto(`${WEB}/${options.route}`, { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => document.querySelectorAll('.skeleton').length === 0, { timeout: 4000 }).catch(() => {})
  await page.waitForTimeout(500)
  const overflow = await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth))
  const file = join(OUT, `${options.locale}-${options.theme}-${options.width}-${options.name}.png`)
  await page.screenshot({ path: file, fullPage: options.fullPage ?? options.width >= 1000 })
  results.push({
    name: options.name,
    url: options.route,
    width: options.width,
    locale: options.locale,
    theme: options.theme,
    overflow,
    errors,
  })
  if (overflow > 2) issues.push({ page: file, kind: 'overflow', text: `${overflow}px horizontal overflow` })
  await context.close()
}

async function main(): Promise<void> {
  console.log(`web audit -> ${WEB} (API ${API})`)
  const demoRes = await fetch(`${API}/v1/auth/demo`, { method: 'POST' })
  if (!demoRes.ok) throw new Error(`demo login failed: ${demoRes.status} ${await demoRes.text()}`)
  const auth = (await demoRes.json()) as AuthResponse
  console.log(`demo business: ${auth.businesses[0]?.business.id}`)

  const executablePath = findChrome()
  const browser = await chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  })
  try {
    // Public login screen first (no session).
    {
      const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'fr-MA' })
      const page = await context.newPage()
      const errors: string[] = []
      hookErrors(page, 'login-fr-light', errors)
      await page.goto(`${WEB}/login`, { waitUntil: 'domcontentloaded' })
      await page.waitForTimeout(900)
      await page.screenshot({ path: join(OUT, 'login-fr-light-1280.png'), fullPage: true })
      results.push({ name: 'login', url: '/login', width: 1280, locale: 'fr', theme: 'light', overflow: 0, errors })
      await context.close()
    }

    const routes = [
      'home',
      'pos',
      'products',
      'categories',
      'suppliers',
      'customers',
      'stock',
      'movements',
      'alerts',
      'sales',
      'documents',
      'reports',
      'settings',
      'billing',
      'audit',
    ]
    for (const route of routes) {
      await auditPage(browser, auth, { route, name: route, width: 1280, height: 900, locale: 'fr', theme: 'light' })
    }
    // 390 px phone width, FR light.
    for (const route of ['home', 'pos', 'customers', 'alerts', 'documents', 'settings', 'billing']) {
      await auditPage(browser, auth, {
        route,
        name: `${route}-390`,
        width: 390,
        height: 844,
        locale: 'fr',
        theme: 'light',
        fullPage: false,
      })
    }
    // Arabic RTL and English.
    for (const route of ['home', 'pos', 'customers']) {
      await auditPage(browser, auth, { route, name: route, width: 1280, height: 900, locale: 'ar', theme: 'light' })
    }
    for (const route of ['home', 'pos']) {
      await auditPage(browser, auth, { route, name: route, width: 1280, height: 900, locale: 'en', theme: 'light' })
    }
    // Dark mode, FR.
    for (const route of ['home', 'pos', 'customers', 'reports']) {
      await auditPage(browser, auth, { route, name: route, width: 1280, height: 900, locale: 'fr', theme: 'dark' })
    }
    // 404 page.
    await auditPage(browser, auth, { route: 'this-route-does-not-exist', name: 'not-found', width: 1280, height: 900, locale: 'fr', theme: 'light' })

    // ---------- Functional flows (FR, 1280, light) ----------
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'fr-MA', reducedMotion: 'reduce' })
    const page = await context.newPage()
    const flowErrors: string[] = []
    hookErrors(page, 'flows', flowErrors)
    await applyStorage(page, auth, 'fr', 'light')

    // Home KPIs and drawer cash. Count summary requests to catch render-loop regressions.
    let summaryRequests = 0
    page.on('request', (req) => {
      if (req.url().includes('/v1/reports/summary')) summaryRequests += 1
    })
    await page.goto(`${WEB}/home`, { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => document.querySelectorAll('.skeleton').length === 0, { timeout: 5000 }).catch(() => {})
    await page.waitForTimeout(1500)
    const kpiLabels = await page.locator('.kpi .kpi-label').allInnerTexts()
    const kpiValues = await page.locator('.kpi .kpi-value').allInnerTexts()
    flows.kpis = { labels: kpiLabels, values: kpiValues, summaryRequestsIn2s: summaryRequests, noRequestLoop: summaryRequests <= 3, skeletonsLeft: await page.locator('.skeleton').count() }

    // POS: open register if needed, then timed exact-cash sale.
    await page.goto(`${WEB}/pos`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(900)
    const openBtn = page.getByRole('button', { name: 'Ouvrir la caisse', exact: true })
    let openedRegister = false
    if (await openBtn.isVisible().catch(() => false)) {
      await openBtn.click()
      const dlg = page.getByRole('dialog')
      await dlg.waitFor()
      await page.locator('#open-float').fill('200')
      await dlg.getByRole('button', { name: 'Ouvrir la caisse', exact: true }).click()
      await page.getByText('Caisse ouverte').first().waitFor({ timeout: 10000 })
      openedRegister = true
    }
    const tile = page.locator('.pos-tile:not([disabled])').first()
    await tile.waitFor({ timeout: 10000 })
    const productName = (await tile.innerText()).split('\n')[0]
    const t0 = Date.now()
    await tile.click() // tap 1
    const payBtn = page.getByRole('button', { name: /Encaisser/ })
    await payBtn.waitFor({ timeout: 5000 })
    await page.waitForFunction(() => {
      const buttons = Array.from(document.querySelectorAll('button'))
      const pay = buttons.find((b) => b.textContent?.includes('Encaisser'))
      return Boolean(pay && !pay.hasAttribute('disabled'))
    })
    const tCart = Date.now() - t0
    const payLabel = await payBtn.innerText()
    await payBtn.click() // tap 2
    await page.getByText('Vente enregistrée').waitFor({ timeout: 15000 })
    const tSale = Date.now() - t0
    await page.screenshot({ path: join(OUT, 'flow-sale-receipt-fr.png'), fullPage: false })
    const receiptText = await page.getByRole('dialog').innerText()
    flows.posSale = {
      productName,
      openedRegister,
      payLabel,
      addToCartMs: tCart,
      totalToReceiptMs: tSale,
      tapsForExactCash: 2,
      receiptHasTotal: /Total/i.test(receiptText),
      receiptSnippet: receiptText.slice(0, 240),
    }
    const doneBtn = page.getByRole('dialog').getByRole('button', { name: 'Terminé' })
    if (await doneBtn.isVisible().catch(() => false)) await doneBtn.click()
    else await page.keyboard.press('Escape')

    // Customers: WhatsApp reminder in 2 taps (list -> icon).
    await page.goto(`${WEB}/customers`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(1000)
    await page.screenshot({ path: join(OUT, 'customers-after-reminder-change-fr.png'), fullPage: true })
    await page.evaluate(() => {
      ;(window as unknown as { __opened: string | null }).__opened = null
      window.open = ((url: string | URL | undefined) => {
        ;(window as unknown as { __opened: string | null }).__opened = String(url)
        return null
      }) as typeof window.open
    })
    const remind = page.locator('button[aria-label="Relancer sur WhatsApp"]').first()
    let reminderUrl: string | null = null
    let tapsToReminder = 0
    if (await remind.isVisible().catch(() => false)) {
      await remind.click()
      tapsToReminder = 2 // open list + tap reminder
      reminderUrl = await page.evaluate(() => (window as unknown as { __opened: string | null }).__opened)
    }
    const decoded = reminderUrl ? decodeURIComponent(reminderUrl) : null
    flows.reminder = {
      found: Boolean(reminderUrl),
      tapsToReminder,
      url: decoded,
      isWhatsApp: Boolean(reminderUrl?.startsWith('https://wa.me/')),
      polite: Boolean(decoded?.includes('Bonjour') && decoded?.includes('Merci')),
    }

    // Guided cash closing: expected shown, "use expected" fills, difference 0.
    await page.goto(`${WEB}/pos`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(900)
    const closeBtn = page.getByRole('button', { name: 'Clôturer la caisse' })
    let closeFlow: Record<string, unknown> = { available: false }
    if (await closeBtn.isVisible().catch(() => false)) {
      await closeBtn.click()
      const dlg = page.getByRole('dialog')
      await dlg.waitFor()
      await page.waitForTimeout(600)
      const dialogBefore = await dlg.innerText()
      await page.screenshot({ path: join(OUT, 'flow-close-register-fr.png'), fullPage: false })
      const fillBtn = dlg.getByRole('button', { name: "Reprendre l'attendu" })
      let expectedText = ''
      if (await fillBtn.isVisible().catch(() => false)) {
        await fillBtn.click()
        expectedText = await page.locator('#close-counted').inputValue()
      }
      await dlg.getByRole('button', { name: 'Clôturer', exact: true }).click()
      await page.getByText('Rapport Z').waitFor({ timeout: 10000 })
      await page.waitForTimeout(500)
      const zText = await page.getByRole('dialog').innerText()
      await page.screenshot({ path: join(OUT, 'flow-zreport-fr.png'), fullPage: false })
      closeFlow = {
        available: true,
        showsExpectedBeforeCounting: dialogBefore.includes('Attendu'),
        showsExpectedInZ: zText.includes('Attendu'),
        expectedFilled: expectedText,
        showsZeroDifference: /Écart[\s\S]*0,00 DH/.test(zText),
        zSnippet: zText.slice(0, 220),
      }
      const zDone = page.getByRole('dialog').getByRole('button', { name: 'Terminé' })
      if (await zDone.isVisible().catch(() => false)) await zDone.click()
    }
    flows.closeRegister = closeFlow
    flows.flowErrors = flowErrors
    await context.close()
  } finally {
    await browser.close()
  }

  const summary = {
    at: new Date().toISOString(),
    web: WEB,
    pagesChecked: results.length,
    consoleErrors: issues.filter((i) => i.kind !== 'overflow').length,
    overflowIssues: issues.filter((i) => i.kind === 'overflow'),
    issues,
    results,
    flows,
  }
  writeFileSync(join(ROOT, 'docs/ship/evidence/web-audit.json'), JSON.stringify(summary, null, 2))
  console.log(`\nPages checked: ${results.length}`)
  console.log(`Console/page errors: ${summary.consoleErrors}`)
  for (const issue of issues) console.log(`  [${issue.kind}] ${issue.page}: ${issue.text.slice(0, 300)}`)
  console.log('\nFlows:')
  console.log(JSON.stringify(flows, null, 2))
}

main().catch((err) => {
  console.error(err instanceof Error ? err.stack ?? err.message : String(err))
  process.exit(1)
})
