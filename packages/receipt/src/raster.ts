/**
 * 1-bit raster renderer for thermal printers (ESC/POS `GS v 0`) and PNG exports.
 * Renders the ticket with Canvas 2D: correct Arabic shaping and RTL, tabular
 * alignment, crisp QR modules and Code 128 bars. No business logic lives here.
 */
import { code128B } from './code128'
import { labelLines, type ReceiptBlock, type ReceiptLayout } from './primitives'
import { buildQrMatrix, planQrRaster } from './qr'
import type { PaperWidthMm } from './types'

export interface RasterMetric {
  width: number
}

export interface RasterContext {
  fillStyle: string
  font: string
  textAlign: string
  textBaseline: string
  direction: string
  measureText(text: string): RasterMetric
  fillText(text: string, x: number, y: number): void
  fillRect(x: number, y: number, w: number, h: number): void
  drawImage(image: unknown, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number): void
  getImageData(sx: number, sy: number, sw: number, sh: number): { data: Uint8ClampedArray; width: number; height: number }
}

export interface RasterCanvas {
  width: number
  height: number
  ctx: RasterContext
  toPng(): Uint8Array
}

export type RasterFactory = (width: number, height: number) => RasterCanvas

export interface LoadedImage {
  width: number
  height: number
  source: unknown
}

export type ImageLoader = (dataUrl: string) => Promise<LoadedImage | null> | LoadedImage | null

export interface RasterOptions {
  widthDots?: number
  factory: RasterFactory
  imageLoader?: ImageLoader
  /** Logo threshold 0..255 (default 170). */
  threshold?: number
  /** Floyd–Steinberg dithering for the logo (default off: threshold gives crisper small logos). */
  dither?: boolean
}

export interface RasterResult {
  width: number
  height: number
  /** Packed 1-bit MSB-first row-major bitmap, base64 encoded. */
  dataBase64: string
  /** PNG bytes of the same bitmap. */
  pngBytes: Uint8Array
}

export function widthDotsForPaper(paperWidth: PaperWidthMm): number {
  if (paperWidth === 58) return 384
  if (paperWidth === 80) return 576
  if (paperWidth === 148) return 1184
  return 1664
}

function baseFontDots(widthDots: number): number {
  if (widthDots <= 384) return 22
  if (widthDots <= 576) return 28
  if (widthDots <= 1200) return 34
  return 40
}

const FONT_LATIN = 'Inter, "DejaVu Sans", sans-serif'
const FONT_ARABIC = 'Cairo, "Noto Sans Arabic", "DejaVu Sans", sans-serif'

function font(size: number, bold: boolean, arabic: boolean): string {
  return `${bold ? '700' : '400'} ${size}px ${arabic ? FONT_ARABIC : FONT_LATIN}`
}

type Op =
  | { kind: 'text'; text: string; x: number; y: number; font: string; align: 'left' | 'right' | 'center'; color: 'black' | 'white'; rtl: boolean }
  | { kind: 'rect'; x: number; y: number; w: number; h: number; color: 'black' | 'white' }
  | { kind: 'band'; x: number; y: number; w: number; h: number }
  | { kind: 'raster'; x: number; y: number; w: number; h: number; bytes: Uint8Array }

function toBase64(bytes: Uint8Array): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] ?? 0
    const b = bytes[i + 1] ?? 0
    const c = bytes[i + 2] ?? 0
    const triple = (a << 16) | (b << 8) | c
    out += alphabet[(triple >> 18) & 63]
    out += alphabet[(triple >> 12) & 63]
    out += i + 1 < bytes.length ? alphabet[(triple >> 6) & 63] : '='
    out += i + 2 < bytes.length ? alphabet[triple & 63] : '='
  }
  return out
}

/** Pack a grayscale/luminance pass into 1-bit MSB-first rows (black = 1). */
export function packMonochrome(data: Uint8ClampedArray, width: number, height: number, threshold = 128): Uint8Array {
  const widthBytes = Math.ceil(width / 8)
  const packed = new Uint8Array(widthBytes * height)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4
      const r = data[i] ?? 255
      const g = data[i + 1] ?? 255
      const b = data[i + 2] ?? 255
      const a = data[i + 3] ?? 255
      const lum = 0.299 * r + 0.587 * g + 0.114 * b
      if (a > 128 && lum < threshold) {
        const index = y * widthBytes + (x >> 3)
        packed[index] = (packed[index] ?? 0) | (0x80 >> (x & 7))
      }
    }
  }
  return packed
}

/** Convert a scaled colour logo image into a packed 1-bit bitmap with threshold or FS dithering. */
function ditherToBitmap(data: Uint8ClampedArray, width: number, height: number, threshold: number, dither: boolean): Uint8Array {
  const lum = new Float32Array(width * height)
  for (let i = 0; i < width * height; i += 1) {
    const p = i * 4
    const a = data[p + 3] ?? 255
    const r = data[p] ?? 255
    const g = data[p + 1] ?? 255
    const b = data[p + 2] ?? 255
    // Transparent pixels print as white (paper).
    lum[i] = a > 128 ? 0.299 * r + 0.587 * g + 0.114 * b : 255
  }
  const widthBytes = Math.ceil(width / 8)
  const packed = new Uint8Array(widthBytes * height)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x
      let value = lum[i] ?? 255
      if (dither) value = value > 24 && value < 231 ? Math.min(255, Math.max(0, value)) : value
      const black = value < threshold
      if (black) {
        const index = y * widthBytes + (x >> 3)
        packed[index] = (packed[index] ?? 0) | (0x80 >> (x & 7))
      }
      if (dither) {
        const old = black ? 0 : 255
        const error = value - old
        if (x + 1 < width) lum[i + 1] = (lum[i + 1] ?? 0) + (error * 7) / 16
        if (y + 1 < height) {
          const rowBelow = i + width
          if (x > 0) lum[rowBelow - 1] = (lum[rowBelow - 1] ?? 0) + (error * 3) / 16
          lum[rowBelow] = (lum[rowBelow] ?? 0) + (error * 5) / 16
          if (x + 1 < width) lum[rowBelow + 1] = (lum[rowBelow + 1] ?? 0) + (error * 1) / 16
        }
      }
    }
  }
  return packed
}

interface Measurer {
  wrap(text: string, fontCss: string, maxWidth: number): string[]
  width(text: string, fontCss: string): number
}

function makeMeasurer(ctx: RasterContext): Measurer {
  const width = (text: string, fontCss: string): number => {
    ctx.font = fontCss
    return ctx.measureText(text).width
  }
  const wrap = (text: string, fontCss: string, maxWidth: number): string[] => {
    ctx.font = fontCss
    const out: string[] = []
    for (const paragraph of text.split('\n')) {
      const words = paragraph.split(/\s+/).filter(Boolean)
      if (words.length === 0) {
        out.push('')
        continue
      }
      let line = ''
      for (const word of words) {
        const candidate = line ? `${line} ${word}` : word
        if (ctx.measureText(candidate).width <= maxWidth) {
          line = candidate
          continue
        }
        if (line) out.push(line)
        if (ctx.measureText(word).width <= maxWidth) {
          line = word
        } else {
          // Hard-break an oversized word so it never clips at the paper edge.
          let rest = word
          while (ctx.measureText(rest).width > maxWidth && rest.length > 1) {
            let cut = rest.length - 1
            while (cut > 1 && ctx.measureText(rest.slice(0, cut)).width > maxWidth) cut -= 1
            out.push(rest.slice(0, cut))
            rest = rest.slice(cut)
          }
          line = rest
        }
      }
      if (line) out.push(line)
    }
    return out.length > 0 ? out : ['']
  }
  return { wrap, width }
}

/**
 * Render the layout to a 1-bit thermal bitmap and PNG.
 * Two-pass: measure with a scratch surface, then draw on the final surface.
 */
export async function rasterizeLayout(layout: ReceiptLayout, options: RasterOptions): Promise<RasterResult> {
  const width = options.widthDots ?? widthDotsForPaper(layout.paperWidth)
  const base = Math.round(baseFontDots(width) * (layout.options.fontSize === 'large' ? 1.16 : 1))
  const small = Math.round(base * 0.86)
  const pad = Math.round(base * 0.65)
  const content = width - pad * 2
  const lang = layout.language
  const showsAr = lang === 'ar' || lang === 'bi'
  const lineHeightFor = (size: number) => Math.round(size * 1.42)

  const scratch = options.factory(width, 24)
  const measure = makeMeasurer(scratch.ctx)
  const ops: Op[] = []
  let y = pad

  const pushText = (
    text: string,
    o: { size: number; bold?: boolean | undefined; align?: 'left' | 'right' | 'center' | undefined; arabic?: boolean | undefined; rtl?: boolean | undefined; color?: 'black' | 'white' | undefined; gap?: number | undefined },
  ) => {
    const f = font(o.size, Boolean(o.bold), Boolean(o.arabic))
    const lh = lineHeightFor(o.size)
    if (!text) return
    ops.push({
      kind: 'text',
      text,
      x: o.align === 'right' ? width - pad : o.align === 'center' ? width / 2 : pad,
      y,
      font: f,
      align: o.align ?? 'left',
      color: o.color ?? 'black',
      rtl: Boolean(o.rtl),
    })
    y += lh + (o.gap ?? 0)
  }

  const pushWrapped = (
    text: string,
    o: { size: number; bold?: boolean | undefined; align?: 'left' | 'right' | 'center' | undefined; arabic?: boolean | undefined; rtl?: boolean | undefined; color?: 'black' | 'white' | undefined; maxWidth?: number | undefined; gap?: number | undefined },
  ) => {
    const f = font(o.size, Boolean(o.bold), Boolean(o.arabic))
    const lines = measure.wrap(text, f, o.maxWidth ?? content)
    for (const line of lines) pushText(line, o)
    if (o.gap && lines.length === 0) y += o.gap
  }

  const pushLabels = (
    label: { fr: string; ar: string },
    o: { size: number; bold?: boolean | undefined; align?: 'left' | 'right' | 'center' | undefined; color?: 'black' | 'white' | undefined; maxWidth?: number | undefined; gap?: number | undefined },
  ) => {
    const lines = labelLines(label, lang)
    for (const line of lines) {
      // Latin-only lines (address, phone, Latin names) stay LTR even in Arabic mode.
      const isArabic = /[\u0600-\u06FF]/.test(line)
      const isBilingualSecond = lang === 'bi' && line === label.ar && label.ar !== label.fr
      pushWrapped(line, {
        ...o,
        arabic: isArabic,
        rtl: isArabic,
        align: isBilingualSecond ? 'right' : o.align,
      })
    }
  }

  const divider = (arch: boolean) => {
    y += Math.round(base * 0.35)
    if (arch) {
      defs.push({ x: Math.round(width / 2 - base * 3), y, w: Math.round(base * 6), h: Math.round(base * 0.9) })
      y += Math.round(base * 0.9) + Math.round(base * 0.35)
    } else {
      dashes.push({ x: pad, y, w: content })
      y += Math.round(base * 0.35)
    }
  }
  // Dividers are recorded as lightweight markers resolved after measuring (they do not depend on height).
  const defs: { x: number; y: number; w: number; h: number }[] = []
  const dashes: { x: number; y: number; w: number }[] = []

  const images: { opIndex: number; dataUrl: string; maxW: number; maxH: number }[] = []

  const render = async (block: ReceiptBlock): Promise<void> => {
    switch (block.type) {
      case 'logo': {
        const maxW = Math.min(content, Math.round(width <= 384 ? 190 : width <= 576 ? 250 : 320))
        const maxH = Math.round(base * 4.2)
        if (options.imageLoader) {
          images.push({ opIndex: ops.length, dataUrl: block.dataUrl, maxW, maxH })
          ops.push({ kind: 'raster', x: Math.round((width - maxW) / 2), y, w: maxW, h: maxH, bytes: new Uint8Array(0) })
          y += maxH + Math.round(base * 0.3)
        }
        return
      }
      case 'heading': {
        y += Math.round(base * 0.1)
        pushLabels(block.label, { size: base, bold: true, align: 'center', maxWidth: content })
        return
      }
      case 'center': {
        const size = block.size === 'xl' ? base * 1.5 : block.size === 'lg' ? base * 1.18 : block.size === 'md' ? base : small
        const isBand = block.tone === 'danger' && block.size === 'lg'
        if (isBand) {
          const labelLinesList = labelLines(block.label, lang)
          // Shrink the band font until the longest line fits on one row (wraps only if still too wide).
          let bandSize = Math.round(size)
          for (const l of labelLinesList) {
            while (bandSize > base * 0.8 && measure.width(l, font(bandSize, true, /[\u0600-\u06FF]/.test(l))) > content - base * 1.2) bandSize -= 1
          }
          const wrapped = labelLinesList.flatMap((l) => measure.wrap(l, font(bandSize, true, /[\u0600-\u06FF]/.test(l)), content - base))
          const lh = lineHeightFor(bandSize)
          const boxH = wrapped.length * lh + Math.round(base * 0.6)
          const boxY = y - Math.round(base * 0.15)
          ops.push({ kind: 'band', x: pad, y: boxY, w: content, h: boxH })
          let ty = boxY + Math.round(base * 0.3)
          for (const line of wrapped) {
            const arabic = lang === 'ar' || (lang === 'bi' && /[\u0600-\u06FF]/.test(line))
            ops.push({ kind: 'text', text: line, x: width / 2, y: ty, font: font(bandSize, true, arabic), align: 'center', color: 'white', rtl: arabic })
            ty += lh
          }
          y = boxY + boxH + Math.round(base * 0.3)
          return
        }
        pushLabels(block.label, { size: Math.round(size), bold: block.weight === 'bold', align: 'center', maxWidth: content })
        return
      }
      case 'text':
        pushLabels(block.label, { size: block.size === 'md' ? base : small, bold: block.weight === 'bold', align: block.align === 'center' ? 'center' : 'left', maxWidth: content })
        return
      case 'meta': {
        const label = labelLines(block.label, lang).join(' / ')
        const f = font(Math.round(small), false, false)
        const valueW = measure.width(block.value, f)
        const labelLinesWrapped = measure.wrap(label, f, Math.max(40, content - valueW - base * 0.5))
        labelLinesWrapped.forEach((line, index) => {
          const lh = lineHeightFor(Math.round(small))
          ops.push({ kind: 'text', text: line, x: pad, y: y + index * lh, font: f, align: 'left', color: 'black', rtl: false })
        })
        ops.push({ kind: 'text', text: block.value, x: width - pad, y, font: f, align: 'right', color: 'black', rtl: false })
        y += Math.max(labelLinesWrapped.length, 1) * lineHeightFor(Math.round(small))
        return
      }
      case 'kv': {
        const emphasis = block.emphasis
        const size = emphasis === 'large' ? Math.round(base * 1.32) : emphasis === 'total' ? Math.round(base * 1.12) : Math.round(base)
        const bold = emphasis !== 'normal'
        if (emphasis === 'total' || emphasis === 'large') {
          ops.push({ kind: 'rect', x: pad, y: y + Math.round(base * 0.12), w: content, h: emphasis === 'total' ? Math.max(2, Math.round(base * 0.08)) : Math.max(1, Math.round(base * 0.04)), color: 'black' })
          y += Math.round(base * 0.42)
        }
        if (emphasis === 'large') {
          const lh = lineHeightFor(size)
          // Emphasised remaining amount: inverted band with the value, label above.
          pushLabels(block.label, { size: Math.round(base), bold: true, align: 'left', maxWidth: content })
          const valueText = lang === 'ar' ? block.valueAr : block.valueFr
          const boxY = y
          const boxH = lh + Math.round(base * 0.35)
          ops.push({ kind: 'band', x: pad, y: boxY, w: content, h: boxH })
          ops.push({ kind: 'text', text: valueText, x: width - pad, y: boxY + Math.round(base * 0.16), font: font(size, true, false), align: 'right', color: 'white', rtl: false })
          y = boxY + boxH + Math.round(base * 0.2)
          return
        }
        const value = lang === 'ar' ? block.valueAr : block.valueFr
        const vf = font(size, bold, false)
        const valueW = measure.width(value, vf)
        const lf = font(size, bold, false)
        const labelText = labelLines(block.label, lang).join(' / ')
        const wrappedLabel = measure.wrap(labelText, lf, Math.max(40, content - valueW - base * 0.4))
        const lh = lineHeightFor(size)
        const first = wrappedLabel[0] ?? ''
        if (measure.width(first, lf) + base * 0.4 + valueW <= content) {
          ops.push({ kind: 'text', text: first, x: pad, y, font: lf, align: 'left', color: 'black', rtl: false })
          ops.push({ kind: 'text', text: value, x: width - pad, y, font: vf, align: 'right', color: 'black', rtl: false })
          y += lh
          for (const extra of wrappedLabel.slice(1)) {
            ops.push({ kind: 'text', text: extra, x: pad, y, font: lf, align: 'left', color: 'black', rtl: false })
            y += lh
          }
        } else {
          for (const line of wrappedLabel) {
            ops.push({ kind: 'text', text: line, x: pad, y, font: lf, align: 'left', color: 'black', rtl: false })
            y += lh
          }
          ops.push({ kind: 'text', text: value, x: width - pad, y, font: vf, align: 'right', color: 'black', rtl: false })
          y += lh
        }
        return
      }
      case 'item': {
        const nameSize = Math.round(base)
        const detailSize = Math.round(small)
        pushWrapped(block.nameFr, { size: nameSize, bold: true, align: 'left', maxWidth: content })
        if (showsAr && block.nameAr) {
          pushWrapped(block.nameAr, { size: nameSize, bold: true, align: 'right', arabic: true, rtl: true, maxWidth: content })
        }
        const detail = lang === 'ar' ? block.detailAr : block.detailFr
        const total = lang === 'ar' ? block.totalAr : block.totalFr
        const df = font(detailSize, false, false)
        const tf = font(detailSize, true, false)
        const lh = lineHeightFor(detailSize)
        ops.push({ kind: 'text', text: detail, x: pad, y, font: df, align: 'left', color: 'black', rtl: false })
        ops.push({ kind: 'text', text: total, x: width - pad, y, font: tf, align: 'right', color: 'black', rtl: false })
        y += lh
        if (block.discountFr) {
          const disc = lang === 'ar' ? block.discountAr ?? block.discountFr : block.discountFr
          ops.push({ kind: 'text', text: disc, x: width - pad, y, font: df, align: 'right', color: 'black', rtl: false })
          y += lh
        }
        y += Math.round(base * 0.18)
        return
      }
      case 'tva': {
        const headers = lang === 'ar' ? block.headersAr : block.headersFr
        const rows = block.rows.map((r) => (lang === 'ar' ? r.ar : r.fr))
        const size = Math.round(small * 0.95)
        const hf = font(size, true, false)
        const rf = font(size, false, false)
        const gap = Math.round(base * 0.6)
        const cols = Math.max(headers.length, 1)
        const colW = new Array<number>(cols).fill(0)
        for (let c = 0; c < cols; c += 1) {
          colW[c] = measure.width(headers[c] ?? '', hf)
          for (const row of rows) colW[c] = Math.max(colW[c] ?? 0, measure.width(row[c] ?? '', rf))
        }
        const totalColsW = colW.reduce((a, b) => a + b, 0)
        const remaining = Math.max(0, content - totalColsW - gap * (cols - 1))
        const xs: number[] = []
        let cursor = pad
        for (let c = 0; c < cols; c += 1) {
          const w = (colW[c] ?? 0) + (c === 0 ? remaining : 0)
          xs.push(cursor + w)
          cursor += w + gap
        }
        const lh = lineHeightFor(size)
        const drawRow = (cells: string[], f: string, bold: boolean) => {
          for (let c = 0; c < cols; c += 1) {
            const cell = cells[c] ?? ''
            if (!cell) continue
            const right = c > 0 ? xs[c] ?? width - pad : pad
            ops.push({ kind: 'text', text: cell, x: right ?? width - pad, y, font: f, align: c > 0 ? 'right' : 'left', color: 'black', rtl: false })
          }
          y += lh
          void bold
        }
        drawRow(headers, hf, true)
        for (const row of rows) drawRow(row, rf, false)
        y += Math.round(base * 0.15)
        return
      }
      case 'divider':
        divider(block.arch)
        return
      case 'qr': {
        const matrix = buildQrMatrix(block.data, 'M')
        const plan = planQrRaster(matrix, content, block.minModuleDots)
        if (!plan) {
          // Cannot keep the minimum module size: never print an unscannable QR, print the link instead.
          pushWrapped(block.data, { size: small, align: 'center', maxWidth: content })
          return
        }
        y += Math.round(base * 0.35)
        const x0 = Math.round((width - plan.sideDots) / 2)
        const y0 = y
        const m = plan.moduleDots
        ops.push({ kind: 'rect', x: x0, y: y0, w: plan.sideDots, h: plan.sideDots, color: 'white' })
        for (let r = 0; r < matrix.size; r += 1) {
          const row = matrix.modules[r] ?? []
          let c = 0
          while (c < matrix.size) {
            if (!row[c]) {
              c += 1
              continue
            }
            let run = 1
            while (c + run < matrix.size && row[c + run]) run += 1
            ops.push({ kind: 'rect', x: x0 + (c + 4) * m, y: y0 + (r + 4) * m, w: run * m, h: m, color: 'black' })
            c += run
          }
        }
        y = y0 + plan.sideDots + Math.round(base * 0.25)
        if (block.caption) pushLabels(block.caption, { size: small, bold: true, align: 'center', maxWidth: content })
        return
      }
      case 'barcode': {
        let widths: number[]
        try {
          widths = code128B(block.data)
        } catch {
          return
        }
        const totalModules = widths.reduce((a, b) => a + b, 0)
        const moduleDots = Math.max(1, Math.min(4, Math.floor(content / totalModules)))
        const barW = totalModules * moduleDots
        const x0 = Math.round((width - barW) / 2)
        const barH = Math.round(base * 1.9)
        y += Math.round(base * 0.35)
        ops.push({ kind: 'rect', x: x0, y, w: barW, h: barH, color: 'white' })
        let cursor = x0
        widths.forEach((w, index) => {
          const dots = w * moduleDots
          if (index % 2 === 0) ops.push({ kind: 'rect', x: cursor, y, w: dots, h: barH, color: 'black' })
          cursor += dots
        })
        y += barH + Math.round(base * 0.18)
        ops.push({ kind: 'text', text: block.data, x: width / 2, y, font: font(Math.round(small), false, false), align: 'center', color: 'black', rtl: false })
        y += lineHeightFor(Math.round(small))
        if (block.caption) {
          const cap = labelLines(block.caption, lang).join(' · ')
          ops.push({ kind: 'text', text: cap, x: width / 2, y, font: font(Math.round(small * 0.9), false, false), align: 'center', color: 'black', rtl: false })
          y += lineHeightFor(Math.round(small * 0.9))
        }
        return
      }
      case 'spacer':
        y += block.size === 'sm' ? Math.round(base * 0.4) : Math.round(base * 0.8)
        return
    }
  }

  for (const block of layout.blocks) await render(block)

  const height = Math.max(y + pad, base * 4)
  const final = options.factory(width, height)
  const ctx = final.ctx
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, height)
  ctx.textBaseline = 'top'

  // Resolve logos into 1-bit rasters (cached per data URL size).
  if (options.imageLoader && images.length > 0) {
    for (const entry of images) {
      const loaded = await options.imageLoader(entry.dataUrl)
      const op = ops[entry.opIndex]
      if (!loaded || !op || op.kind !== 'raster') continue
      const scale = Math.min(1, entry.maxW / loaded.width, entry.maxH / loaded.height)
      const w = Math.max(1, Math.round(loaded.width * scale))
      const h = Math.max(1, Math.round(loaded.height * scale))
      const temp = options.factory(w, h)
      temp.ctx.fillStyle = '#ffffff'
      temp.ctx.fillRect(0, 0, w, h)
      temp.ctx.drawImage(loaded.source, 0, 0, loaded.width, loaded.height, 0, 0, w, h)
      const { data } = temp.ctx.getImageData(0, 0, w, h)
      const bytes = ditherToBitmap(data, w, h, options.threshold ?? 170, Boolean(options.dither))
      op.x = Math.round((width - w) / 2)
      op.w = w
      op.h = h
      op.bytes = bytes
    }
  }

  // Draw ops.
  for (const op of ops) {
    if (op.kind === 'text') {
      ctx.font = op.font
      ctx.fillStyle = op.color === 'white' ? '#ffffff' : '#000000'
      ctx.textAlign = op.align === 'center' ? 'center' : op.align === 'right' ? 'right' : 'left'
      ctx.direction = op.rtl ? 'rtl' : 'ltr'
      ctx.fillText(op.text, op.x, op.y)
    } else if (op.kind === 'rect') {
      ctx.fillStyle = op.color === 'white' ? '#ffffff' : '#000000'
      ctx.fillRect(op.x, op.y, op.w, op.h)
    } else if (op.kind === 'band') {
      ctx.fillStyle = '#000000'
      ctx.fillRect(op.x, op.y, op.w, op.h)
    } else if (op.kind === 'raster') {
      if (op.bytes.length === 0) continue
      ctx.fillStyle = '#000000'
      const widthBytes = Math.ceil(op.w / 8)
      for (let row = 0; row < op.h; row += 1) {
        let col = 0
        while (col < op.w) {
          const byte = op.bytes[row * widthBytes + (col >> 3)] ?? 0
          const bit = (byte >> (7 - (col & 7))) & 1
          if (!bit) {
            col += 1
            continue
          }
          let run = 1
          while (col + run < op.w) {
            const idx = row * widthBytes + ((col + run) >> 3)
            const b = op.bytes[idx] ?? 0
            if (((b >> (7 - ((col + run) & 7))) & 1) === 0) break
            run += 1
          }
          ctx.fillRect(op.x + col, op.y + row, run, 1)
          col += run
        }
      }
    }
  }
  ctx.direction = 'ltr'

  // Dashed dividers and the arch motif.
  ctx.fillStyle = '#000000'
  for (const dash of dashes) {
    const dashW = Math.max(3, Math.round(base * 0.18))
    const thickness = Math.max(1, Math.round(base * 0.055))
    for (let x = dash.x; x < dash.x + dash.w; x += dashW * 2) {
      ctx.fillRect(x, dash.y, Math.min(dashW, dash.x + dash.w - x), thickness)
    }
  }
  for (const arch of defs) {
    // Arch motif: flat base with a raised centre arch, drawn as small blocks.
    const thickness = Math.max(1, Math.round(base * 0.07))
    const steps = Math.max(24, arch.w);
    for (let i = 0; i < steps; i += 1) {
      const t = i / (steps - 1)
      const dx = Math.abs(t - 0.5) * 2 // 0 centre, 1 edges
      const rise = Math.round((1 - Math.pow(dx, 2.2)) * arch.h * 0.55)
      ctx.fillRect(Math.round(arch.x + t * arch.w), arch.y + Math.round(arch.h * 0.35) - rise, Math.ceil(arch.w / steps) + 1, thickness)
    }
  }

  const image = ctx.getImageData(0, 0, width, height)
  const packed = packMonochrome(image.data, width, height, 128)
  return {
    width,
    height,
    dataBase64: toBase64(packed),
    pngBytes: final.toPng(),
  }
}
