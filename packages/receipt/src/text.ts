/** Plain-text renderer (SMS fallback, fast Latin-only thermal text mode). */
import { labelLines, type ReceiptBlock, type ReceiptLayout } from './primitives'
import type { ReceiptLanguage } from './types'

export function textWidthChars(layout: ReceiptLayout): number {
  if (layout.paperWidth === 58) return 32
  if (layout.paperWidth === 80) return 48
  return 64
}

/** Visible width: combining marks are zero-width, everything else counts as one cell. */
function cellWidth(text: string): number {
  let width = 0
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0
    if (code >= 0x064b && code <= 0x065f) continue
    width += 1
  }
  return width
}

/** Wrap text at spaces; a word longer than the line is hard-broken (never mid-word otherwise). */
export function wrapText(text: string, width: number): string[] {
  const max = Math.max(4, width)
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
      if (cellWidth(candidate) <= max) {
        line = candidate
        continue
      }
      if (line) out.push(line)
      if (cellWidth(word) <= max) {
        line = word
      } else {
        // Hard-break an oversized word so it never overflows the paper.
        let rest = word
        while (cellWidth(rest) > max) {
          let cut = 0
          let acc = 0
          for (const ch of rest) {
            if (acc >= max) break
            acc += 1
            cut += ch.length
          }
          out.push(rest.slice(0, Math.max(1, cut)))
          rest = rest.slice(Math.max(1, cut))
        }
        line = rest
      }
    }
    if (line) out.push(line)
  }
  return out.length > 0 ? out : ['']
}

function padCenter(text: string, width: number): string {
  const w = cellWidth(text)
  if (w >= width) return text
  const left = Math.floor((width - w) / 2)
  return ' '.repeat(left) + text
}

function padRight(text: string, width: number): string {
  const w = cellWidth(text)
  return w >= width ? text : ' '.repeat(width - w) + text
}

function twoColumns(left: string[], right: string, width: number): string[] {
  const out: string[] = []
  const rw = cellWidth(right)
  const first = left[0] ?? ''
  if (cellWidth(first) + 1 + rw <= width) {
    out.push(first + ' '.repeat(width - cellWidth(first) - rw) + right)
    for (const extra of left.slice(1)) out.push(extra)
    return out
  }
  // Label does not fit next to the value: label first, value on its own right-aligned line.
  out.push(...left)
  out.push(padRight(right, width))
  return out
}

function labels(block: { fr: string; ar: string }, language: ReceiptLanguage): string[] {
  return labelLines(block, language)
}

function value(block: { valueFr: string; valueAr: string }, language: ReceiptLanguage): string {
  return language === 'ar' ? block.valueAr : block.valueFr
}

function renderBlock(block: ReceiptBlock, layout: ReceiptLayout, width: number): string[] {
  const lang = layout.language
  const out: string[] = []
  switch (block.type) {
    case 'logo':
      return out
    case 'heading':
      for (const l of labels(block.label, lang)) out.push(...wrapText(l, width).map((x) => padCenter(x, width)))
      return out
    case 'center':
    case 'text':
      for (const l of labels(block.label, lang)) {
        for (const wrapped of wrapText(l, width)) out.push(block.type === 'text' && block.align === 'start' ? wrapped : padCenter(wrapped, width))
      }
      return out
    case 'meta': {
      const label = labels(block.label, lang).join(' / ')
      for (const line of wrapText(`${label}: ${block.value}`, width)) out.push(line)
      return out
    }
    case 'kv': {
      const left: string[] = []
      for (const l of labels(block.label, lang)) left.push(...wrapText(l, width))
      const right = value(block, lang)
      if (block.emphasis === 'total' || block.emphasis === 'large') {
        out.push('-'.repeat(width))
      }
      out.push(...twoColumns(left, right, width))
      return out
    }
    case 'item': {
      const fr = wrapText(block.nameFr, width)
      out.push(...fr)
      if ((lang === 'ar' || lang === 'bi') && block.nameAr) {
        out.push(...wrapText(block.nameAr, width).map((x) => padRight(x, width)))
      }
      const detail = lang === 'ar' ? block.detailAr : block.detailFr
      const total = lang === 'ar' ? block.totalAr : block.totalFr
      out.push(...twoColumns([detail], total, width))
      if (block.discountFr) {
        const disc = lang === 'ar' ? block.discountAr ?? block.discountFr : block.discountFr
        out.push(padRight(disc, width))
      }
      return out
    }
    case 'tva': {
      const headers = (lang === 'ar' ? block.headersAr : block.headersFr).map((h) => h.toUpperCase())
      const rows = block.rows.map((r) => (lang === 'ar' ? r.ar : r.fr))
      const widths = headers.map((h, i) => Math.max(cellWidth(h), ...rows.map((r) => cellWidth(r[i] ?? '')), 4))
      const joinRow = (cells: string[]): string => {
        const first = (cells[0] ?? '').padEnd(widths[0] ?? 4, ' ')
        const rest = cells.slice(1).map((cell, idx) => (cell ?? '').padStart(widths[idx + 1] ?? 4, ' '))
        return `${first} ${rest.join(' ')}`.trimEnd()
      }
      out.push(joinRow(headers))
      for (const r of rows) out.push(joinRow(r))
      return out
    }
    case 'divider':
      out.push((block.arch ? '·-· ' : '-').repeat(block.arch ? Math.ceil(width / 4) : width).slice(0, width))
      return out
    case 'qr':
      out.push(padCenter('[QR]', width))
      for (const l of block.caption ? labels(block.caption, lang) : []) out.push(...wrapText(l, width).map((x) => padCenter(x, width)))
      for (const line of wrapText(block.data, width)) out.push(padCenter(line, width))
      return out
    case 'barcode':
      out.push(padCenter(`[Code128] ${block.data}`, width))
      for (const l of block.caption ? labels(block.caption, lang) : []) out.push(padCenter(l, width))
      return out
    case 'spacer':
      out.push('')
      return out
  }
}

/** Render the ticket as plain text (lines joined with `\n`). */
export function renderText(layout: ReceiptLayout): string {
  const width = textWidthChars(layout)
  const lines: string[] = []
  for (const block of layout.blocks) lines.push(...renderBlock(block, layout, width))
  return `${lines.join('\n')}\n`
}
