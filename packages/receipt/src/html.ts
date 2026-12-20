/** HTML/CSS receipt renderer: browser print (58/80 mm, A5, A4), digital copy and preview. */
import { tokens } from '@managie/design-tokens'
import { code128B } from './code128'
import { labelLines, type ReceiptBlock, type ReceiptLayout } from './primitives'
import { buildQrMatrix } from './qr'
import type { PaperWidthMm, ReceiptLanguage } from './types'

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] ?? ch)
}

type Label = { fr: string; ar: string }

/** Render a label pair as one or two lines. */
function containsArabic(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text)
}

export function htmlLabel(label: Label, language: ReceiptLanguage, tag = 'span', className = ''): string {
  const cls = className ? ` class="${className}"` : ''
  if (language === 'fr') return `<${tag}${cls}>${escapeHtml(label.fr)}</${tag}>`
  if (language === 'ar') {
    const text = label.ar || label.fr
    if (!containsArabic(text)) return `<${tag}${cls} dir="ltr">${escapeHtml(text)}</${tag}>`
    return `<${tag}${cls}><span class="ar" lang="ar" dir="rtl">${escapeHtml(text)}</span></${tag}>`
  }
  const arText = label.ar && label.ar !== label.fr && containsArabic(label.ar) ? label.ar : ''
  const ar = arText ? `<span class="bi-ar ar" lang="ar" dir="rtl">${escapeHtml(arText)}</span>` : ''
  return `<${tag}${cls}><span class="bi-fr">${escapeHtml(label.fr)}</span>${ar}</${tag}>`
}

export function qrSvg(data: string, sizeCss = 128): string {
  const matrix = buildQrMatrix(data, 'M')
  const quiet = 4
  const total = matrix.size + quiet * 2
  const path: string[] = []
  for (let r = 0; r < matrix.size; r += 1) {
    const row = matrix.modules[r] ?? []
    for (let c = 0; c < matrix.size; c += 1) {
      if (row[c]) path.push(`M${c + quiet} ${r + quiet}h1v1h-1z`)
    }
  }
  return `<svg class="r-qr-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${sizeCss}" height="${sizeCss}" role="img" aria-label="QR code"><rect width="${total}" height="${total}" fill="${tokens.light.surface}"/><path d="${path.join('')}" fill="${tokens.light.text}"/></svg>`
}

export function barcodeSvg(data: string, height = 44): string {
  let widths: number[]
  try {
    widths = code128B(data)
  } catch {
    return ''
  }
  const total = widths.reduce((a, b) => a + b, 0)
  let x = 0
  const rects: string[] = []
  widths.forEach((w, i) => {
    if (i % 2 === 0) rects.push(`<rect x="${x}" y="0" width="${w}" height="${height}" fill="${tokens.light.text}"/>`)
    x += w
  })
  return `<svg class="r-barcode-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${height}" preserveAspectRatio="none" role="img" aria-label="Code 128 ${escapeHtml(data)}">${rects.join('')}</svg>`
}

const ARCH_DIVIDER = `<svg class="r-arch" viewBox="0 0 120 12" preserveAspectRatio="none" aria-hidden="true"><path d="M2 10h34c6 0 8-6 14-6h20c6 0 8 6 14 6h34" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>`

function renderBlock(block: ReceiptBlock, layout: ReceiptLayout): string {
  const language = layout.language
  switch (block.type) {
    case 'logo':
      return `<div class="r-logo"><img src="${escapeHtml(block.dataUrl)}" alt=""></div>`
    case 'heading':
      return `<div class="r-heading">${htmlLabel(block.label, language)}</div>`
    case 'center': {
      const tone = block.tone === 'danger' ? ' r-danger' : block.tone === 'muted' ? ' r-muted' : ''
      const band = block.tone === 'danger' && block.size === 'lg' ? ' r-band' : ''
      return `<div class="r-center r-${block.size}${block.weight === 'bold' ? ' r-bold' : ''}${tone}${band}">${htmlLabel(block.label, language)}</div>`
    }
    case 'text': {
      const tone = block.tone === 'muted' ? ' r-muted' : ''
      return `<div class="r-text r-${block.size}${block.weight === 'bold' ? ' r-bold' : ''}${tone} r-${block.align === 'center' ? 'center' : 'start'}">${htmlLabel(block.label, language)}</div>`
    }
    case 'meta': {
      const label = labelLines(block.label, language).map((l) => escapeHtml(l)).join(' / ')
      return `<div class="r-meta"><span>${label}</span><span class="mono">${escapeHtml(block.value)}</span></div>`
    }
    case 'kv': {
      const value = language === 'ar' ? block.valueAr : block.valueFr
      const cls = block.emphasis === 'total' ? ' r-total' : block.emphasis === 'large' ? ' r-large' : block.emphasis === 'bold' ? ' r-bold' : ''
      const tone = block.tone === 'danger' ? ' r-danger' : ''
      return `<div class="r-kv${cls}${tone}">${htmlLabel(block.label, language, 'span', 'r-kv-label')}<span class="r-kv-value mono">${escapeHtml(value)}</span></div>`
    }
    case 'item': {
      const showAr = language === 'ar' || language === 'bi'
      const nameAr = showAr && block.nameAr ? `<div class="r-item-name ar r-rtl" lang="ar" dir="rtl">${escapeHtml(block.nameAr)}</div>` : ''
      const nameFr = language === 'ar' ? '' : `<div class="r-item-name">${escapeHtml(block.nameFr)}</div>`
      const detail = language === 'ar' ? block.detailAr : block.detailFr
      const total = language === 'ar' ? block.totalAr : block.totalFr
      const discount = block.discountFr ? `<div class="r-item-discount mono">${escapeHtml(language === 'ar' ? block.discountAr ?? block.discountFr : block.discountFr)}</div>` : ''
      return `<div class="r-item">${nameFr}${nameAr}<div class="r-item-row"><span class="mono">${escapeHtml(detail)}</span><span class="mono r-item-total">${escapeHtml(total)}</span></div>${discount}</div>`
    }
    case 'tva': {
      const headers = language === 'ar' ? block.headersAr : block.headersFr
      const rows = block.rows.map((r) => (language === 'ar' ? r.ar : r.fr))
      const th = headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')
      const tr = rows.map((r) => `<tr>${r.map((cell, i) => `<td${i > 0 ? ' class="mono r-right"' : ''}>${escapeHtml(cell)}</td>`).join('')}</tr>`).join('')
      return `<table class="r-tva"><thead><tr>${th}</tr></thead><tbody>${tr}</tbody></table>`
    }
    case 'divider':
      return block.arch ? `<div class="r-divider r-divider-arch">${ARCH_DIVIDER}</div>` : '<hr class="r-divider">'
    case 'qr': {
      const caption = block.caption ? htmlLabel(block.caption, language, 'div', 'r-qr-caption') : ''
      const size = layout.paperWidth === 58 ? 112 : layout.paperWidth === 80 ? 136 : 160
      return `<div class="r-qr">${qrSvg(block.data, size)}${caption}</div>`
    }
    case 'barcode': {
      const caption = block.caption ? htmlLabel(block.caption, language, 'div', 'r-barcode-caption') : ''
      return `<div class="r-barcode">${barcodeSvg(block.data)}<div class="r-barcode-value mono">${escapeHtml(block.data)}</div>${caption}</div>`
    }
    case 'spacer':
      return `<div class="r-spacer r-spacer-${block.size}"></div>`
  }
}

/** Scoped stylesheet for the receipt body. Uses brand tokens only. */
export function receiptCss(): string {
  const c = tokens.light
  return `
.r-receipt { color: ${c.text}; background: ${c.surface}; font-family: Inter, "Noto Sans Arabic", "DejaVu Sans", sans-serif; font-size: 11.5px; line-height: 1.38; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.r-receipt * { box-sizing: border-box; }
.r-receipt.r-large-font { font-size: 13.5px; }
.r-receipt .ar, .r-receipt .r-rtl { font-family: Cairo, "Noto Sans Arabic", "DejaVu Sans", sans-serif; }
.r-receipt .bi-ar { display: block; direction: rtl; }
.r-receipt .mono { font-variant-numeric: tabular-nums; white-space: nowrap; }
.r-receipt .r-right { text-align: right; }
.r-logo { text-align: center; margin-bottom: 6px; }
.r-logo img { max-width: 150px; max-height: 52px; object-fit: contain; filter: grayscale(1) contrast(1.25); }
.r-heading { text-align: center; font-family: Outfit, Inter, "Noto Sans Arabic", sans-serif; font-weight: 600; letter-spacing: 0.06em; font-size: 12px; text-transform: uppercase; margin: 2px 0 6px; color: ${c.primary}; }
.r-center { text-align: center; }
.r-text.r-start { text-align: start; }
.r-lg { font-size: 15px; }
.r-xl { font-size: 19px; }
.r-md { font-size: 11.5px; }
.r-sm { font-size: 9.5px; }
.r-bold { font-weight: 700; }
.r-muted { color: ${c.textMuted}; }
.r-danger { color: ${c.text}; font-weight: 800; }
.r-band { background: ${c.text}; color: ${c.surface}; padding: 5px 8px; border-radius: 4px; margin: 6px 0; font-family: Outfit, Inter, "Noto Sans Arabic", sans-serif; letter-spacing: 0.04em; }
.r-band .ar { letter-spacing: 0; }
.r-meta { display: flex; justify-content: space-between; gap: 10px; font-size: 10.5px; }
.r-kv { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; padding: 1.5px 0; }
.r-kv-label { min-width: 0; }
.r-kv-value { text-align: right; flex-shrink: 0; }
.r-kv.r-total { border-top: 2px solid ${c.text}; margin-top: 4px; padding-top: 5px; font-weight: 700; font-size: 14px; }
.r-kv.r-large { font-weight: 800; font-size: 17px; padding: 4px 0; background: ${c.surfaceAlt}; border-radius: 4px; padding-inline: 6px; }
.r-item { padding: 2px 0; }
.r-item-name { font-weight: 500; }
.r-item-row { display: flex; justify-content: space-between; gap: 8px; font-size: 10.5px; color: ${c.text2}; }
.r-item-total { color: ${c.text}; font-weight: 600; }
.r-item-discount { text-align: right; font-size: 10px; color: ${c.textMuted}; }
.r-tva { width: 100%; border-collapse: collapse; margin: 5px 0 2px; font-size: 10px; }
.r-tva th { text-align: left; font-weight: 600; color: ${c.textMuted}; border-bottom: 1px solid ${c.border}; padding: 2px 0; }
.r-tva th:not(:first-child), .r-tva td:not(:first-child) { text-align: right; }
.r-tva td { padding: 1.5px 0; }
.r-divider { border: 0; border-top: 1px dashed ${c.border}; margin: 7px 0; }
.r-divider-arch { text-align: center; color: ${c.primary}; margin: 6px 0; }
.r-arch { width: 96px; height: 10px; display: inline-block; }
.r-qr { text-align: center; margin: 8px auto 4px; }
.r-qr-svg { display: block; margin: 0 auto 3px; image-rendering: pixelated; }
.r-qr-caption { font-size: 10px; font-weight: 600; }
.r-barcode { text-align: center; margin: 8px auto 4px; }
.r-barcode-svg { width: 82%; max-width: 260px; height: 40px; display: block; margin: 0 auto 2px; }
.r-barcode-value { font-size: 10.5px; letter-spacing: 0.08em; }
.r-barcode-caption { font-size: 9px; color: ${c.textMuted}; }
.r-spacer-sm { height: 4px; }
.r-spacer-md { height: 8px; }
`
}

export interface HtmlRenderOptions {
  /** Paper width the receipt is laid out for; defaults to the layout width. */
  widthMm?: PaperWidthMm
  /** Render a full document with @page rules ready to print (default true). */
  standalone?: boolean
  /** Extra title for the print dialog. */
  title?: string
  /** Direction override (Arabic-first tickets). */
  direction?: 'ltr' | 'rtl'
}

function receiptBody(layout: ReceiptLayout): string {
  const large = layout.options.fontSize === 'large' ? ' r-large-font' : ''
  const dir = layout.language === 'ar' ? 'rtl' : 'ltr'
  const body = layout.blocks.map((block) => renderBlock(block, layout)).join('\n')
  return `<div class="r-receipt${large}" dir="${dir}" lang="${layout.language === 'ar' ? 'ar' : 'fr'}">${body}</div>`
}

/** Render the receipt as an HTML fragment (for previews and embedding). */
export function renderReceiptFragment(layout: ReceiptLayout): string {
  return `<style>${receiptCss()}</style>${receiptBody(layout)}`
}

/**
 * Render a full HTML document ready for the browser print dialog or a digital copy page.
 * `@page` matches the selected paper: 58 mm, 80 mm (roll) or A5/A4.
 */
export function renderReceiptHtml(layout: ReceiptLayout, opts: HtmlRenderOptions = {}): string {
  const width = opts.widthMm ?? layout.paperWidth
  const direction = opts.direction ?? (layout.language === 'ar' ? 'rtl' : 'ltr')
  const isSheet = width === 148 || width === 210
  const pageSize = width === 148 ? 'A5' : width === 210 ? 'A4' : `${width}mm auto`
  const margin = isSheet ? '10mm' : width === 58 ? '2mm' : '3mm'
  const containerWidth = isSheet ? '100%' : `${width}mm`
  const body = receiptBody(layout)
  const css = receiptCss()
  if (opts.standalone === false) return `<style>${css}</style><div class="r-page" style="width:${containerWidth};margin:0 auto">${body}</div>`
  return `<!doctype html>
<html lang="${layout.language === 'ar' ? 'ar' : 'fr'}" dir="${direction}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(opts.title ?? 'Ticket')}</title>
<style>
@page { size: ${pageSize}; margin: ${margin}; }
html, body { margin: 0; padding: 0; background: ${tokens.light.surface}; }
body { width: ${containerWidth}; margin: 0 auto; }
@media print { body { width: auto; } }
${css}
</style>
</head>
<body>${body}</body>
</html>`
}

/** Decode a base64 data URL into raw bytes (used by the web canvas loader). */
export function dataUrlToBytes(dataUrl: string): { mime: string; bytes: Uint8Array } | null {
  const match = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(dataUrl)
  if (!match) return null
  const mime = match[1] ?? 'application/octet-stream'
  if (!match[2]) return null
  try {
    const binary = atob(match[3] ?? '')
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
    return { mime, bytes }
  } catch {
    return null
  }
}
