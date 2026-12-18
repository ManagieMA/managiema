import { fetchApiBlob } from './api'

export interface PrintBusiness {
  id?: string
  name: string
  legal_form?: string | null
  capital?: string | null
  address?: string | null
  city?: string | null
  ice?: string | null
  if_number?: string | null
  rc?: string | null
  rc_tribunal?: string | null
  patente?: string | null
  cnss?: string | null
  rib?: string | null
  phone?: string | null
  email?: string | null
  subject_to_tva?: boolean
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] ?? ch)
}

let logoCache: { businessId: string | null; url: string | null } | null = null
let brandLogoPromise: Promise<string | null> | null = null

export function invalidateBusinessLogoCache(): void {
  logoCache = null
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error ?? new Error('read failed'))
    reader.readAsDataURL(blob)
  })
}

/** Fetch the current tenant's uploaded logo as a data URL (cached per business). */
export async function getBusinessLogoDataUrl(businessId: string | null | undefined): Promise<string | null> {
  const id = businessId ?? null
  if (logoCache && logoCache.businessId === id) return logoCache.url
  try {
    const blob = await fetchApiBlob('/v1/businesses/current/logo')
    if (!blob.size) throw new Error('empty logo')
    const url = await blobToDataUrl(blob)
    logoCache = { businessId: id, url }
    return url
  } catch {
    logoCache = { businessId: id, url: null }
    return null
  }
}

/** Official managie.ma fallback logo shipped with the web app. */
export function getBrandLogoDataUrl(): Promise<string | null> {
  brandLogoPromise ??= (async () => {
    try {
      const res = await fetch('/brand/managie-icon-color.svg')
      if (!res.ok) return null
      const blob = await res.blob()
      return blobToDataUrl(blob)
    } catch {
      return null
    }
  })()
  return brandLogoPromise
}

const PRINT_CSS = `
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; color: #111; background: #fff; }
  body { font-family: "Segoe UI", Tahoma, "Noto Sans Arabic", Arial, sans-serif; font-size: 11.5px; line-height: 1.4; }
  .doc { width: 100%; }
  .doc-logo { display: block; max-width: 160px; max-height: 56px; margin: 0 auto 6px; object-fit: contain; }
  .doc-biz { text-align: center; margin-bottom: 8px; }
  .doc-biz h1 { margin: 0; font-size: 15px; letter-spacing: 0.2px; }
  .doc-biz p { margin: 1px 0; font-size: 10.5px; }
  .doc-sep { border: 0; border-top: 1px dashed #333; margin: 8px 0; }
  .doc-title { text-align: center; font-size: 13px; font-weight: 700; margin: 4px 0 8px; }
  .doc-meta { display: flex; justify-content: space-between; gap: 8px; font-size: 10.5px; margin-bottom: 6px; }
  table { width: 100%; border-collapse: collapse; }
  td, th { padding: 2px 0; vertical-align: top; font-size: 11px; }
  th { text-align: left; font-size: 10px; text-transform: uppercase; border-bottom: 1px solid #333; }
  th.right, td.right { text-align: right; }
  td.right, .mono { white-space: nowrap; }
  .row-total { display: flex; justify-content: space-between; gap: 10px; padding: 2px 0; }
  .row-total.strong { font-weight: 700; font-size: 12.5px; border-top: 1px solid #333; margin-top: 3px; padding-top: 4px; }
  .muted { color: #555; font-size: 10px; }
  .footer { margin-top: 12px; padding-top: 6px; border-top: 1px solid #ccc; text-align: center; font-size: 9.5px; color: #555; }
  .footer .app { font-weight: 700; letter-spacing: 0.2px; }
`

function businessHeaderHtml(business: PrintBusiness | null | undefined, logoUrl: string | null | undefined): string {
  const parts: string[] = []
  if (logoUrl) parts.push(`<img class="doc-logo" src="${escapeHtml(logoUrl)}" alt="">`)
  if (business) {
    const legal: string[] = []
    if (business.legal_form) legal.push(escapeHtml(business.legal_form))
    if (business.capital) legal.push(`Capital ${escapeHtml(business.capital)}`)
    if (business.address || business.city) legal.push(escapeHtml([business.address, business.city].filter(Boolean).join(', ')))
    const ids: string[] = []
    if (business.ice) ids.push(`ICE ${escapeHtml(business.ice)}`)
    if (business.if_number) ids.push(`IF ${escapeHtml(business.if_number)}`)
    if (business.rc) ids.push(`RC ${escapeHtml(business.rc)}${business.rc_tribunal ? ` (${escapeHtml(business.rc_tribunal)})` : ''}`)
    if (business.patente) ids.push(`Patente ${escapeHtml(business.patente)}`)
    if (business.cnss) ids.push(`CNSS ${escapeHtml(business.cnss)}`)
    const contact: string[] = []
    if (business.phone) contact.push(escapeHtml(business.phone))
    if (business.email) contact.push(escapeHtml(business.email))
    parts.push(`<div class="doc-biz">
      <h1>${escapeHtml(business.name)}</h1>
      ${legal.length ? `<p>${legal.join(' · ')}</p>` : ''}
      ${ids.length ? `<p>${ids.join(' · ')}</p>` : ''}
      ${contact.length ? `<p>${contact.join(' · ')}</p>` : ''}
    </div>`)
  }
  return parts.join('')
}

export interface PrintPageOptions {
  title: string
  business: PrintBusiness | null | undefined
  logoUrl?: string | null
  /** Receipt-style 58/80mm width, or A4. */
  widthMm?: 58 | 80 | 210
  bodyHtml: string
  footerLabel: string
  legalNote?: string | null
  direction?: 'ltr' | 'rtl'
}

export function buildPrintHtml(options: PrintPageOptions): string {
  const width = options.widthMm ?? 80
  const header = businessHeaderHtml(options.business, options.logoUrl ?? null)
  const direction = options.direction === 'rtl' ? 'rtl' : 'ltr'
  return `<!doctype html>
<html lang="${options.direction === 'rtl' ? 'ar' : 'fr'}" dir="${direction}">
<head>
<meta charset="utf-8">
<title>${escapeHtml(options.title)}</title>
<style>
@page { size: ${width}mm auto; margin: ${width === 210 ? '12mm' : '3mm'}; }
${PRINT_CSS}
body { width: ${width === 210 ? 'auto' : `${width}mm`}; margin: 0 auto; }
.doc-logo-slot:empty { display: none; }
${direction === 'rtl' ? 'th { text-align: right; } th.right, td.right { text-align: left; }' : ''}
</style>
</head>
<body>
<div class="doc">
  ${header}
  <hr class="doc-sep">
  <div class="doc-title">${escapeHtml(options.title)}</div>
  ${options.bodyHtml}
  ${options.legalNote ? `<p class="muted" style="margin-top:8px;text-align:center">${escapeHtml(options.legalNote)}</p>` : ''}
  <div class="footer"><span class="app">${escapeHtml(options.footerLabel)}</span></div>
</div>
</body>
</html>`
}

/** Print an HTML document through a hidden iframe, waiting for layout/images/fonts before printing. */
export function printHtml(html: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const iframe = document.createElement('iframe')
    iframe.setAttribute('aria-hidden', 'true')
    iframe.tabIndex = -1
    iframe.style.position = 'fixed'
    iframe.style.right = '0'
    iframe.style.bottom = '0'
    iframe.style.width = '0'
    iframe.style.height = '0'
    iframe.style.border = '0'
    iframe.style.visibility = 'hidden'
    let settled = false
    const cleanup = () => window.setTimeout(() => iframe.remove(), 1500)
    const fail = (err: unknown) => {
      if (settled) return
      settled = true
      cleanup()
      reject(err instanceof Error ? err : new Error('print failed'))
    }
    const run = async () => {
      if (settled) return
      const win = iframe.contentWindow
      if (!win) {
        fail(new Error('print frame unavailable'))
        return
      }
      try {
        await Promise.all(
          Array.from(win.document.images).map((img) =>
            img.complete
              ? Promise.resolve()
              : new Promise<void>((res) => {
                  img.onload = () => res()
                  img.onerror = () => res()
                }),
          ),
        )
        const fonts = (win.document as Document & { fonts?: { ready?: Promise<unknown> } }).fonts
        if (fonts?.ready) await fonts.ready
      } catch {
        // continue printing even if fonts fail
      }
      window.setTimeout(() => {
        if (settled) return
        try {
          win.focus()
          win.print()
          settled = true
          cleanup()
          resolve()
        } catch (err) {
          fail(err)
        }
      }, 60)
    }
    iframe.onload = () => void run()
    iframe.onerror = () => fail(new Error('print frame failed'))
    document.body.appendChild(iframe)
    try {
      const doc = iframe.contentDocument
      if (!doc) {
        fail(new Error('print document unavailable'))
        return
      }
      doc.open()
      doc.write(html)
      doc.close()
    } catch (err) {
      fail(err)
    }
  })
}

export async function printBusinessDocument(options: Omit<PrintPageOptions, 'logoUrl'> & { businessId?: string | null }): Promise<void> {
  let logoUrl = options.businessId ? await getBusinessLogoDataUrl(options.businessId) : null
  if (!logoUrl) logoUrl = await getBrandLogoDataUrl()
  await printHtml(buildPrintHtml({ ...options, logoUrl }))
}

/** Open a PDF/blob in a new tab, falling back to a download when popups are blocked. */
export function openBlob(blob: Blob, filename = 'document.pdf'): 'opened' | 'downloaded' {
  const url = URL.createObjectURL(blob)
  const opened = window.open(url, '_blank', 'noopener,noreferrer')
  if (opened) {
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
    return 'opened'
  }
  const link = document.createElement('a')
  link.href = url
  link.download = filename.replace(/[^\w.-]/g, '_')
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return 'downloaded'
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
