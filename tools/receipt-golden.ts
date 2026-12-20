#!/usr/bin/env bun
/**
 * Golden renders and scannability checks for the receipt package.
 * Writes PNGs to .ai/evidence/receipts/ (git-ignored) and fails on overflow,
 * non-determinism, unreadable QR or slow renders.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  bunImageLoader,
  bunRasterFactory,
  blurRaster,
  creditTicket,
  decodeQrFromRaster,
  renderCase,
  sampleLogoDataUrl,
  sampleTicket,
} from './lib/receipt-harness'
import { buildLayout, buildQrMatrix, code128B, planQrRaster, rasterizeLayout, renderText, type ReceiptData, type ReceiptLanguage, type TemplateId } from '../packages/receipt/src/index'

const OUT = join(process.cwd(), '.ai/evidence/receipts')
mkdirSync(OUT, { recursive: true })
const logo = await sampleLogoDataUrl()
const payUrl = 'https://pay.managie.ma/p/Ab3dEfGh1jKlMnOpQrStUv'
const failures: string[] = []
const report: string[] = []
function check(ok: boolean, message: string) {
  if (!ok) failures.push(message)
  report.push(`${ok ? 'PASS' : 'FAIL'} ${message}`)
}

// 1. Text-mode wrapping never exceeds the paper width (Latin only).
for (const width of [58, 80] as const) {
  const layout = buildLayout(creditTicket({ logo, payUrl, partial: true }), { paperWidth: width, language: 'fr', template: width === 58 ? 'compact' : 'classique' })
  const text = renderText(layout)
  const max = width === 58 ? 32 : 48
  const lines = text.split('\n')
  check(lines.every((l) => [...l.replace(/[\u064b-\u065f]/g, '')].length <= max), `text mode ${width}mm: all lines <= ${max} chars`)
}

// 2. Determinism + speed.
const twenty = sampleTicket({ logo, digitalUrl: null })
const base20 = twenty.lines[0]!
const lines20 = Array.from({ length: 20 }, (_, i) => ({ ...base20, name: `Article ${i + 1}`, quantityMilli: 1000, lineTotal: 750 }))
const twentyTicket: ReceiptData = {
  ...twenty,
  lines: lines20,
  subtotal: 15000,
  total: 15000,
  tvaLines: [{ rateBp: 2000, net: 15000, tax: 0, gross: 15000 }],
  payments: [{ method: 'cash', amount: 15000 }],
  tendered: 15000,
  changeDue: 0,
  paid: 15000,
  amountDue: 0,
}
const layoutA = buildLayout(twentyTicket, { paperWidth: 80, language: 'fr', template: 'classique', showDigitalQr: false })
const layoutB = buildLayout(twentyTicket, { paperWidth: 80, language: 'fr', template: 'classique', showDigitalQr: false })
const started = performance.now()
const rA = await rasterizeLayout(layoutA, { factory: bunRasterFactory, imageLoader: bunImageLoader })
const elapsed = performance.now() - started
const rB = await rasterizeLayout(layoutB, { factory: bunRasterFactory, imageLoader: bunImageLoader })
check(rA.dataBase64 === rB.dataBase64, 'raster render is deterministic')
check(elapsed < 1500, `20-line 80mm ticket rasterized in ${elapsed.toFixed(1)} ms (< 1500 ms)`)
writeFileSync(join(OUT, 'speed-80-fr-20lines.png'), rA.pngBytes)

// 3. Golden matrix: template x paper x language x case.
const widths = [
  { template: 'compact' as TemplateId, paper: 58 as const },
  { template: 'classique' as TemplateId, paper: 80 as const },
  { template: 'detaille' as TemplateId, paper: 148 as const },
  { template: 'detaille' as TemplateId, paper: 210 as const },
]
const languages: ReceiptLanguage[] = ['fr', 'ar', 'bi']
for (const { template, paper } of widths) {
  for (const language of languages) {
    // Paid ticket with digital QR
    const paid = sampleTicket({ logo, digitalUrl: 'https://app.managie.ma/t/V-2026-1042' })
    const paidCase = await renderCase(paid, { template, paperWidth: paper, language, showDigitalQr: paper !== 58, showLogo: true })
    writeFileSync(join(OUT, `paid-${paper}-${language}.png`), paidCase.raster.pngBytes)
    // Credit partial with pay QR
    const creditCase = await renderCase(creditTicket({ logo, payUrl, partial: true }), { template, paperWidth: paper, language, showBalance: language !== 'bi' })
    writeFileSync(join(OUT, `credit-${paper}-${language}.png`), creditCase.raster.pngBytes)
    // Edge margins: no ink in the outer 2 px on either side (no clipping at paper edge).
    for (const [name, res] of [['paid', paidCase.raster], ['credit', creditCase.raster]] as const) {
      check(edgeClean(res, paper), `${name} ${paper}mm ${language}: 2px side margins clean`)
    }
  }
}

// 4. QR scannability at printer resolution + blurred/low-contrast pass.
for (const paper of [58, 80] as const) {
  for (const language of ['fr', 'ar', 'bi'] as const) {
    const result = await renderCase(creditTicket({ logo, payUrl, partial: true }), { template: paper === 58 ? 'compact' : 'classique', paperWidth: paper, language })
    const decoded = await decodeQrFromRaster(result.raster)
    check(decoded?.data === payUrl, `QR decodes at ${paper}mm ${language} (${result.raster.width}px wide)`)
    const blurred = await blurRaster(result.raster)
    const decodedBlur = await decodeQrFromRaster(blurred)
    check(decodedBlur?.data === payUrl, `QR survives blur/low-contrast at ${paper}mm ${language}`)
    const block = result.layout.blocks.find((b) => b.type === 'qr')
    if (block && block.type === 'qr') {
      const plan = planQrRaster(buildQrMatrix(block.data, 'M'), result.raster.width - 2 * Math.round((paper === 58 ? 22 : 28) * 0.65), 4)
      check(Boolean(plan) && (plan?.moduleDots ?? 0) >= 4, `QR module size >= 4 dots at ${paper}mm ${language} (${plan?.moduleDots} dots)`)
    }
  }
}

// 5. Hostile/edge content cases.
const edgeCases: Array<[string, ReceiptData, ReceiptLanguage]> = []
const longName = { ...sampleTicket({ logo, digitalUrl: null }), lines: [{ name: 'Sac de riz basmati premium qualité supérieure marque distributeur 25 kg', nameAr: 'كيس أرز بسمتي فاخر 25 كيلوغرام', quantityMilli: 1000, unitPrice: 32000, lineTotal: 32000, unit: 'piece' }], subtotal: 32000, total: 32000, tvaLines: [{ rateBp: 2000, net: 32000, tax: 0, gross: 32000 }], payments: [{ method: 'card' as const, amount: 32000 }], tendered: 32000, changeDue: 0, paid: 32000, amountDue: 0 }
edgeCases.push(['long-name', longName, 'bi'])
const forty: ReceiptData = { ...twentyTicket, lines: Array.from({ length: 40 }, (_, i) => ({ ...base20, name: `Produit numéro ${i + 1}`, quantityMilli: 1000, lineTotal: 500 })), subtotal: 20000, total: 20000, tvaLines: [{ rateBp: 2000, net: 20000, tax: 0, gross: 20000 }], payments: [{ method: 'cash', amount: 20000 }], tendered: 20000, paid: 20000, amountDue: 0 }
edgeCases.push(['forty-lines', forty, 'fr'])
const exempt: ReceiptData = { ...sampleTicket({ logo, digitalUrl: null }), subjectToTva: false, tvaLines: [], discount: 1000, subtotal: 14950, total: 14950, payments: [{ method: 'cash', amount: 20000 }], tendered: 20000, changeDue: 5050, paid: 14950, amountDue: 0, lines: sampleTicket({ logo }).lines.map((l, i) => ({ ...l, discount: i === 0 ? 1000 : null, lineTotal: i === 0 ? l.lineTotal - 1000 : l.lineTotal })) }
edgeCases.push(['exempt-discount', exempt, 'ar'])
const reprint: ReceiptData = { ...sampleTicket({ logo, digitalUrl: null }), reprint: true }
edgeCases.push(['duplicata', reprint, 'fr'])
const receiptData: ReceiptData = { ...sampleTicket({ logo, digitalUrl: null }), kind: 'payment_receipt', paymentReceipt: { amount: 18500, method: 'transfer', reference: 'PAY-V20261042-AB12CD', remaining: 0 }, amountDue: 0, credit: null }
edgeCases.push(['payment-receipt', receiptData, 'fr'])
for (const [id, data, language] of edgeCases) {
  for (const paper of [58, 80] as const) {
    const result = await renderCase(data, { paperWidth: paper, language, template: paper === 58 ? 'compact' : 'classique', showDigitalQr: false })
    writeFileSync(join(OUT, `edge-${id}-${paper}-${language}.png`), result.raster.pngBytes)
    check(edgeClean(result.raster, paper), `edge ${id} ${paper}mm ${language}: side margins clean`)
    check(result.raster.height > 0 && result.raster.height < 12000, `edge ${id} ${paper}mm ${language}: height sane (${result.raster.height}px)`)
  }
}
check(creditTicket({ logo, payUrl, partial: true }).reprint === false, 'reprint flag defaults to false')
const dup = await renderCase(creditTicket({ logo, payUrl, partial: true, reprint: true }), { paperWidth: 80, language: 'fr', template: 'classique' })
check(dup.layout.blocks.some((b) => b.type === 'center' && b.tone === 'danger' && b.label.fr === 'DUPLICATA'), 'reprint layout shows DUPLICATA block')

// 6. Code 128 sanity: start B, checksum mod 103, stop; decode-independent structural checks.
const w = code128B('V-2026-1042')
check(w.length === (11 + 2) * 6 + 7, `Code128B width symbols for 11 chars (${w.length} modules)`)
// Decode the rendered Code 128 with an independent decoder (ZXing) from the printer-resolution PNG.
const zxing = await import('@zxing/library')
const barcodeResult = await renderCase(sampleTicket({ logo: null, digitalUrl: null }), { template: 'classique', paperWidth: 80, language: 'fr', showBarcode: true, showDigitalQr: false })
const bmp = await bunImageLoader(`data:image/png;base64,${Buffer.from(barcodeResult.raster.pngBytes).toString('base64')}`)
if (bmp) {
  const canvas = bunRasterFactory(barcodeResult.raster.width, barcodeResult.raster.height)
  canvas.ctx.fillStyle = '#ffffff'
  canvas.ctx.fillRect(0, 0, barcodeResult.raster.width, barcodeResult.raster.height)
  canvas.ctx.drawImage(bmp.source, 0, 0, bmp.width, bmp.height, 0, 0, bountyWidth(barcodeResult.raster.width), barcodeResult.raster.height)
  const img = canvas.ctx.getImageData(0, 0, barcodeResult.raster.width, barcodeResult.raster.height)
  const lum = new Uint8ClampedArray(barcodeResult.raster.width * barcodeResult.raster.height)
  for (let i = 0; i < lum.length; i += 1) lum[i] = img.data[i * 4] ?? 255
  const source = new zxing.RGBLuminanceSource(lum, barcodeResult.raster.width, barcodeResult.raster.height)
  const bitmap = new zxing.BinaryBitmap(new zxing.HybridBinarizer(source))
  let decodedText = ''
  try {
    decodedText = new zxing.MultiFormatReader().decode(bitmap, new Map([[zxing.BarcodeFormat.CODE_128, 128]])).getText()
  } catch {
    decodedText = ''
  }
  check(decodedText === 'V-2026-1042', `Code128 decodes with ZXing to ticket ref (got '${decodedText}')`)
} else {
  check(false, 'Code128 decode: could not load raster PNG')
}
function bountyWidth(width: number): number {
  return width
}

function edgeClean(result: { width: number; height: number; dataBase64: string }, _paper: number): boolean {
  const bytes = Buffer.from(result.dataBase64, 'base64')
  const rowBytes = Math.ceil(result.width / 8)
  for (let y = 0; y < result.height; y += 1) {
    const left = bytes[y * rowBytes] ?? 0
    if ((left & 0xc0) !== 0) return false // first two pixels must be white
    const lastIdx = (result.width - 1) >> 3
    const last = bytes[y * rowBytes + lastIdx] ?? 0
    const bit = (result.width - 1) & 7
    if (((last >> (7 - bit)) & 1) !== 0) return false
  }
  return true
}

writeFileSync(join(OUT, 'report.txt'), `${report.join('\n')}\n`)
console.log(report.join('\n'))
if (failures.length > 0) {
  console.error(`\nreceipt golden failed: ${failures.length} check(s)`)
  process.exit(1)
}
console.log(`\nreceipt golden passed (${report.length} checks), images in .ai/evidence/receipts/`)
