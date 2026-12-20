/// <reference types="bun" />
/**
 * Bun harness for golden receipt renders: real Canvas 2D via @napi-rs/canvas,
 * jsQR decoding of printer-resolution bitmaps, and sample ticket fixtures.
 * Used by `tools/receipt-golden.ts` and the receipt tests (not part of the runtime bundle).
 */
import { createCanvas, loadImage } from '@napi-rs/canvas'
import jsQR from 'jsqr'
import {
  buildLayout,
  rasterizeLayout,
  renderReceiptHtml,
  renderText,
  type ImageLoader,
  type RasterFactory,
  type RasterResult,
  type ReceiptData,
  type ReceiptOptions,
} from '../../packages/receipt/src/index'

type Options = Partial<ReceiptOptions>

export const bunRasterFactory: RasterFactory = (width, height) => {
  const canvas = createCanvas(Math.max(1, width), Math.max(1, height))
  const ctx = canvas.getContext('2d')
  return {
    width,
    height,
    ctx: ctx as unknown as import('../../packages/receipt/src/raster').RasterContext,
    toPng: () => new Uint8Array(canvas.toBuffer('image/png')),
  }
}

export const bunImageLoader: ImageLoader = async (dataUrl: string) => {
  try {
    const image = await loadImage(dataUrl)
    return { width: image.width, height: image.height, source: image }
  } catch {
    return null
  }
}

export interface DecodedQr {
  data: string
  location: { topLeft: { x: number; y: number }; bottomRight: { x: number; y: number } }
}

/** Decode the first QR found in a raster result (pixels are read from the rendered PNG). */
export async function decodeQrFromRaster(result: RasterResult): Promise<DecodedQr | null> {
  const image = await loadImage(Buffer.from(result.pngBytes))
  const canvas = createCanvas(result.width, result.height)
  const ctx = canvas.getContext('2d')
  ctx.drawImage(image, 0, 0)
  const data = ctx.getImageData(0, 0, result.width, result.height)
  const decoded = jsQR(new Uint8ClampedArray(data.data), result.width, result.height)
  if (!decoded) return null
  return { data: decoded.data, location: decoded.location }
}

/** Apply a box blur + contrast reduction to simulate a low-quality phone scan of thermal paper. */
export async function blurRaster(result: RasterResult, kernel = 2, contrast = 0.55): Promise<RasterResult> {
  const image = await loadImage(Buffer.from(result.pngBytes))
  const canvas = createCanvas(result.width, result.height)
  const ctx = canvas.getContext('2d')
  ctx.drawImage(image, 0, 0)
  const src = ctx.getImageData(0, 0, result.width, result.height)
  const w = result.width
  const h = result.height
  const out = ctx.createImageData(w, h)
  const lum = (x: number, y: number): number => {
    const i = (Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))) * 4
    return src.data[i] ?? 255
  }
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      let sum = 0
      let n = 0
      for (let dy = -kernel; dy <= kernel; dy += 1) {
        for (let dx = -kernel; dx <= kernel; dx += 1) {
          sum += lum(x + dx, y + dy)
          n += 1
        }
      }
      const avg = sum / n
      // Compress the dynamic range then re-center (simulates grey thermal print under poor light).
      const value = Math.round(128 + (avg - 128) * contrast)
      const i = (y * w + x) * 4
      out.data[i] = value
      out.data[i + 1] = value
      out.data[i + 2] = value
      out.data[i + 3] = 255
    }
  }
  ctx.putImageData(out, 0, 0)
  const blurredPng = new Uint8Array(canvas.toBuffer('image/png'))
  return { ...result, pngBytes: blurredPng }
}

/** Make a tiny valid PNG logo with the managie arch motif (for golden renders). */
export async function sampleLogoDataUrl(): Promise<string> {
  const canvas = createCanvas(240, 96)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, 240, 96)
  ctx.fillStyle = '#0e1330'
  // Arch mark + wordmark shapes.
  ctx.beginPath()
  ctx.moveTo(24, 78)
  ctx.lineTo(24, 46)
  ctx.quadraticCurveTo(24, 18, 48, 18)
  ctx.quadraticCurveTo(72, 18, 72, 46)
  ctx.lineTo(72, 78)
  ctx.lineTo(62, 78)
  ctx.lineTo(62, 46)
  ctx.quadraticCurveTo(62, 30, 48, 30)
  ctx.quadraticCurveTo(34, 30, 34, 46)
  ctx.lineTo(34, 78)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = '#3a3fe4'
  ctx.fillRect(90, 34, 128, 14)
  ctx.fillRect(90, 56, 88, 10)
  return canvas.toDataURL('image/png')
}

export function sampleBusiness(logoDataUrl: string | null) {
  return {
    name: 'Épicerie Al Baraka',
    name_ar: 'بقالة البركة',
    address: '12, rue Hassan II',
    city: 'Casablanca',
    phone: '+212 522 00 11 22',
    ice: '001234567000089',
    if_number: '12345678',
    rc: '112233',
    patente: '44556677',
    subject_to_tva: true,
    logoDataUrl,
  }
}

export interface CaseSpec {
  id: string
  data: ReceiptData
}

export function sampleTicket(opts: { logo: string | null; payUrl?: string | null; digitalUrl?: string | null }): ReceiptData {
  const b = sampleBusiness(opts.logo)
  const lines = [
    { name: 'Lait Centrale 1 L', nameAr: 'حليب سنطرال 1 ل', quantityMilli: 2000, unitPrice: 750, lineTotal: 1500, unit: 'piece' },
    { name: 'Tomates (au kilo)', nameAr: 'طماطم', quantityMilli: 750, unitPrice: 1800, lineTotal: 1350, unit: 'kg' },
    { name: 'Huile Lesieur 5 L', nameAr: 'زيت ليزور 5 ل', quantityMilli: 1000, unitPrice: 9500, lineTotal: 9500, unit: 'piece' },
    { name: 'Bonbons assortis au détail — sachet familial parfum fruits rouges et menthe fraîche', nameAr: 'حلويات مشكلة', quantityMilli: 3000, unitPrice: 1200, lineTotal: 3600, unit: 'piece' },
  ]
  const subtotal = lines.reduce((s, l) => s + l.lineTotal, 0)
  return {
    kind: 'ticket',
    ref: 'V-2026-1042',
    at: '2026-12-20T14:35:00Z',
    register: 'Caisse 1',
    cashier: 'Yassine',
    customerName: null,
    business: {
      name: b.name,
      nameAr: b.name_ar,
      address: '12, rue Hassan II',
      city: 'Casablanca',
      phone: b.phone,
      ice: b.ice,
      ifNumber: b.if_number,
      rc: b.rc,
      patente: b.patente,
      logoDataUrl: b.logoDataUrl,
    },
    lines,
    subtotal,
    discount: 0,
    total: subtotal,
    tvaLines: [{ rateBp: 2000, net: subtotal, tax: 0, gross: subtotal }],
    subjectToTva: true,
    payments: [{ method: 'cash', amount: 20000 }],
    tendered: 20000,
    changeDue: subtotal - 20000 > 0 ? 0 : 20000 - subtotal,
    paid: subtotal,
    amountDue: 0,
    credit: null,
    reprint: false,
    digitalUrl: opts.digitalUrl ?? null,
  }
}

export function creditTicket(opts: { logo: string | null; payUrl?: string | null; partial?: boolean; reprint?: boolean }): ReceiptData {
  const base = sampleTicket({ logo: opts.logo })
  const total = 23500
  const deposit = opts.partial ? 5000 : 0
  const due = total - deposit
  return {
    ...base,
    customerName: 'Ahmed Benali',
    total,
    subtotal: total,
    tvaLines: [{ rateBp: 2000, net: total, tax: 0, gross: total }],
    payments: [
      ...(deposit > 0 ? [{ method: 'cash', amount: deposit }] : []),
      { method: 'credit', amount: due },
    ],
    tendered: deposit,
    changeDue: 0,
    paid: deposit,
    amountDue: due,
    credit: {
      due,
      deposit,
      deadline: '2027-01-15',
      payUrl: opts.payUrl ?? null,
      previousBalance: 12000,
      newBalance: 12000 + due,
    },
    reprint: Boolean(opts.reprint),
  }
}

/** Render one ticket case with options to the three outputs. */
export async function renderCase(data: ReceiptData, options: Options) {
  const layout = buildLayout(data, options)
  const raster = await rasterizeLayout(layout, { factory: bunRasterFactory, imageLoader: bunImageLoader, threshold: 170 })
  return { layout, raster, html: renderReceiptHtml(layout), text: renderText(layout) }
}
