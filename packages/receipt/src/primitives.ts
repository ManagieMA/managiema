/** Shared ticket layout IR, money/quantity/date formatting and label helpers. */

import { formatMoney, type Centimes } from '@managie/domain'
import { LABELS, methodLabel, type LabelPair } from './labels'
import {
  DEFAULT_RECEIPT_OPTIONS,
  type PaperWidthMm,
  type ReceiptData,
  type ReceiptLanguage,
  type ReceiptOptions,
  type TemplateId,
} from './types'

export type ReceiptBlock =
  | { type: 'logo'; dataUrl: string }
  | { type: 'heading'; label: LabelPair }
  | { type: 'center'; label: LabelPair; size: 'xl' | 'lg' | 'md' | 'sm'; weight: 'bold' | 'normal'; tone: 'normal' | 'muted' | 'danger' }
  | { type: 'text'; label: LabelPair; size: 'md' | 'sm'; weight: 'bold' | 'normal'; tone: 'normal' | 'muted'; align: 'start' | 'center' }
  | { type: 'meta'; label: LabelPair; value: string }
  | { type: 'kv'; label: LabelPair; valueFr: string; valueAr: string; emphasis: 'normal' | 'bold' | 'large' | 'total'; tone: 'normal' | 'danger' }
  | { type: 'item'; nameFr: string; nameAr: string | null; detailFr: string; detailAr: string; totalFr: string; totalAr: string; discountFr: string | null; discountAr: string | null }
  | { type: 'tva'; headersFr: string[]; headersAr: string[]; rows: { fr: string[]; ar: string[] }[] }
  | { type: 'divider'; arch: boolean }
  | { type: 'qr'; data: string; caption: LabelPair | null; minModuleDots: number }
  | { type: 'barcode'; data: string; caption: LabelPair | null }
  | { type: 'spacer'; size: 'sm' | 'md' }

export interface ReceiptLayout {
  template: TemplateId
  paperWidth: PaperWidthMm
  language: ReceiptLanguage
  options: ReceiptOptions
  blocks: ReceiptBlock[]
  /** Directory of printable text by language for tests/debug. */
  isReprint: boolean
  hasArabic: boolean
}

export function resolveOptions(options: Partial<ReceiptOptions> | undefined, data: ReceiptData): ReceiptOptions {
  const defaults = DEFAULT_RECEIPT_OPTIONS
  const template = options?.template ?? defaults.template
  const paperWidth = options?.paperWidth ?? (template === 'compact' ? 58 : template === 'detaille' ? 148 : 80)
  const merged: ReceiptOptions = {
    ...defaults,
    ...options,
    template,
    paperWidth,
  }
  // Digital-copy QR default: off on 58 mm, on for 80 mm and A5/A4, unless explicitly set.
  if (options?.showDigitalQr === undefined) merged.showDigitalQr = paperWidth !== 58
  // No payment lines for a payment receipt.
  if (data.kind === 'payment_receipt') merged.showPayments = true
  return merged
}

/** Format integer centimes with the single shared money formatter. */
export function money(lang: 'fr' | 'ar', centimes: number): string {
  return formatMoney(lang, centimes as Centimes)
}

/** Compact amount without currency: "18,00" / "1 250,00". */
export function amount(_lang: 'fr' | 'ar', centimes: number): string {
  const negative = centimes < 0
  const abs = Math.abs(Math.trunc(centimes))
  const whole = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
  const frac = String(abs % 100).padStart(2, '0')
  const sep = ','
  const text = `${whole}${sep}${frac}`
  return negative ? `-${text}` : text
}

/** Format a quantity in thousandths: 0.750 kg -> "0,750 kg"; 2 pieces -> "2". */
export function quantity(qMilli: number, unit?: string | null): string {
  const isWeight = unit === 'kg' || unit === 'litre'
  const whole = Math.floor(qMilli / 1000)
  const frac = String(qMilli % 1000).padStart(3, '0')
  const sep = ','
  const digits = isWeight ? `${whole}${sep}${frac}` : qMilli % 1000 === 0 ? String(whole) : `${whole}${sep}${frac}`
  return isWeight ? `${digits} ${unit === 'kg' ? 'kg' : 'L'}` : digits
}

const CASABLANCA = 'Africa/Casablanca'

export function formatDateTime(iso: string, lang: 'fr' | 'ar'): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const locale = lang === 'ar' ? 'ar-MA-u-nu-latn-ca-gregory' : 'fr-MA'
  try {
    return new Intl.DateTimeFormat(locale, {
      timeZone: CASABLANCA,
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(date)
  } catch {
    // Fallback: deterministic UTC+1 (Morocco abolished DST in 2018).
    const shifted = new Date(date.getTime() + 60 * 60 * 1000)
    const p = (n: number) => String(n).padStart(2, '0')
    return `${p(shifted.getUTCDate())}/${p(shifted.getUTCMonth() + 1)}/${shifted.getUTCFullYear()} ${p(shifted.getUTCHours())}:${p(shifted.getUTCMinutes())}`
  }
}

/** Format a `YYYY-MM-DD` date as `DD/MM/YYYY`. */
export function formatDate(dateKey: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateKey)
  if (!m) return dateKey
  return `${m[3]}/${m[2]}/${m[1]}`
}

/**
 * Build the platform-independent layout IR from ticket data and options.
 * Renderers (HTML, plain text, raster) consume only this IR.
 */
export function buildLayout(data: ReceiptData, rawOptions?: Partial<ReceiptOptions>): ReceiptLayout {
  const options = resolveOptions(rawOptions, data)
  const blocks: ReceiptBlock[] = []
  const lang = options.language
  const showsAr = lang === 'ar' || lang === 'bi'
  const t = (key: keyof typeof LABELS): LabelPair => LABELS[key]
  const method = (m: string): LabelPair => {
    const fr = methodLabel(m, 'fr')
    const ar = methodLabel(m, 'ar')
    return { fr, ar }
  }

  // Header: logo, store identity, legal identity, contact.
  if (options.showLogo && data.business.logoDataUrl) {
    blocks.push({ type: 'logo', dataUrl: data.business.logoDataUrl })
  }
  blocks.push({ type: 'center', label: { fr: data.business.name, ar: data.business.nameAr ?? data.business.name }, size: 'lg', weight: 'bold', tone: 'normal' })
  const address = [data.business.address, data.business.city].filter(Boolean).join(', ')
  if (address) blocks.push({ type: 'center', label: { fr: address, ar: address }, size: 'sm', weight: 'normal', tone: 'normal' })
  if (data.business.phone) blocks.push({ type: 'center', label: { fr: `Tél. ${data.business.phone}`, ar: '' }, size: 'sm', weight: 'normal', tone: 'normal' })
  if (options.showLegal) {
    const ids: LabelPair[] = []
    if (data.business.ice) ids.push({ fr: `ICE ${data.business.ice}`, ar: `ICE ${data.business.ice}` })
    if (data.business.ifNumber) ids.push({ fr: `IF ${data.business.ifNumber}`, ar: `IF ${data.business.ifNumber}` })
    if (data.business.rc) ids.push({ fr: `RC ${data.business.rc}`, ar: `RC ${data.business.rc}` })
    if (data.business.patente) ids.push({ fr: `Patente ${data.business.patente}`, ar: `Patente ${data.business.patente}` })
    for (const id of ids) blocks.push({ type: 'center', label: id, size: 'sm', weight: 'normal', tone: 'muted' })
  }
  blocks.push({ type: 'divider', arch: options.archDivider })

  // Document title and meta.
  if (data.kind === 'payment_receipt') {
    blocks.push({ type: 'heading', label: t('paymentReceipt') })
  } else {
    blocks.push({ type: 'heading', label: t('ticket') })
  }
  if (data.reprint) {
    blocks.push({ type: 'center', label: t('duplicata'), size: 'lg', weight: 'bold', tone: 'danger' })
  }
  blocks.push({ type: 'meta', label: t('metaRef'), value: data.ref })
  blocks.push({ type: 'meta', label: t('metaDate'), value: formatDateTime(data.at, 'fr') })
  if (data.register) blocks.push({ type: 'meta', label: t('metaRegister'), value: data.register })
  if (data.cashier) blocks.push({ type: 'meta', label: t('metaCashier'), value: data.cashier })
  if (data.customerName) blocks.push({ type: 'meta', label: t('metaCustomer'), value: data.customerName })
  blocks.push({ type: 'divider', arch: false })

  if (data.kind === 'payment_receipt' && data.paymentReceipt) {
    blocks.push({ type: 'meta', label: t('receiptFor'), value: data.ref })
    blocks.push({ type: 'kv', label: t('receiptAmount'), valueFr: money('fr', data.paymentReceipt.amount), valueAr: money('ar', data.paymentReceipt.amount), emphasis: 'total', tone: 'normal' })
    blocks.push({ type: 'kv', label: t('receiptMethod'), valueFr: methodLabel(data.paymentReceipt.method, 'fr'), valueAr: methodLabel(data.paymentReceipt.method, 'ar'), emphasis: 'normal', tone: 'normal' })
    if (data.paymentReceipt.reference) {
      blocks.push({ type: 'meta', label: t('receiptReference'), value: data.paymentReceipt.reference })
    }
    blocks.push({ type: 'kv', label: t('due'), valueFr: money('fr', data.paymentReceipt.remaining), valueAr: money('ar', data.paymentReceipt.remaining), emphasis: data.paymentReceipt.remaining > 0 ? 'large' : 'bold', tone: data.paymentReceipt.remaining > 0 ? 'danger' : 'normal' })
  } else {
    // Lines.
    for (const line of data.lines) {
      const q = quantity(line.quantityMilli, line.unit)
      const arName = line.nameAr ?? null
      blocks.push({
        type: 'item',
        nameFr: line.name,
        nameAr: arName && arName !== line.name ? arName : null,
        detailFr: `${q} × ${amount('fr', line.unitPrice)}`,
        detailAr: `${q} × ${amount('ar', line.unitPrice)}`,
        totalFr: amount('fr', line.lineTotal),
        totalAr: amount('ar', line.lineTotal),
        discountFr: line.discount ? `-${amount('fr', line.discount)}` : null,
        discountAr: line.discount ? `-${amount('ar', line.discount)}` : null,
      })
    }
    blocks.push({ type: 'divider', arch: false })

    // Totals.
    if (data.discount > 0) {
      blocks.push({ type: 'kv', label: t('subtotal'), valueFr: money('fr', data.subtotal + data.discount), valueAr: money('ar', data.subtotal + data.discount), emphasis: 'normal', tone: 'normal' })
      blocks.push({ type: 'kv', label: t('discount'), valueFr: `-${money('fr', data.discount)}`, valueAr: `-${money('ar', data.discount)}`, emphasis: 'normal', tone: 'normal' })
    } else {
      blocks.push({ type: 'kv', label: t('subtotal'), valueFr: money('fr', data.subtotal), valueAr: money('ar', data.subtotal), emphasis: 'normal', tone: 'normal' })
    }
    blocks.push({ type: 'kv', label: t('total'), valueFr: money('fr', data.total), valueAr: money('ar', data.total), emphasis: 'total', tone: 'normal' })

    if (options.showTva) {
      if (!data.subjectToTva) {
        blocks.push({ type: 'center', label: t('exempt'), size: 'sm', weight: 'normal', tone: 'muted' })
      } else if (data.tvaLines.length > 0) {
        const headersFr = [LABELS.tvaRate.fr, LABELS.tvaNet.fr, LABELS.tvaTax.fr, LABELS.tvaGross.fr]
        const headersAr = [LABELS.tvaRate.ar, LABELS.tvaNet.ar, LABELS.tvaTax.ar, LABELS.tvaGross.ar]
        const rows = data.tvaLines.map((line) => ({
          fr: [`${(line.rateBp / 100).toFixed(line.rateBp % 100 === 0 ? 0 : 1).replace('.', ',')} %`, amount('fr', line.net), amount('fr', line.tax), amount('fr', line.gross)],
          ar: [`${(line.rateBp / 100).toFixed(line.rateBp % 100 === 0 ? 0 : 1).replace('.', ',')} %`, amount('ar', line.net), amount('ar', line.tax), amount('ar', line.gross)],
        }))
        blocks.push({ type: 'tva', headersFr, headersAr, rows })
      }
    }

    if (options.showPayments && data.payments.length > 0) {
      for (const p of data.payments) {
        if (p.method === 'credit') continue
        blocks.push({ type: 'kv', label: method(p.method), valueFr: money('fr', p.amount), valueAr: money('ar', p.amount), emphasis: 'normal', tone: 'normal' })
      }
    }
    if (options.showTendered && data.tendered > 0 && data.payments.some((p) => p.method === 'cash')) {
      blocks.push({ type: 'kv', label: t('tendered'), valueFr: money('fr', data.tendered), valueAr: money('ar', data.tendered), emphasis: 'normal', tone: 'normal' })
      if (data.changeDue > 0) {
        blocks.push({ type: 'kv', label: t('change'), valueFr: money('fr', data.changeDue), valueAr: money('ar', data.changeDue), emphasis: 'bold', tone: 'normal' })
      }
    }
    if (data.paid > 0 && data.amountDue > 0) {
      blocks.push({ type: 'kv', label: t('paid'), valueFr: money('fr', data.paid), valueAr: money('ar', data.paid), emphasis: 'normal', tone: 'normal' })
    }
  }

  // Credit block: impossible to misread, with the pay QR when a link exists.
  const credit = data.kind === 'ticket' ? data.credit ?? null : null
  if (credit && credit.due > 0) {
    blocks.push({ type: 'divider', arch: false })
    blocks.push({ type: 'center', label: t('creditTitle'), size: 'lg', weight: 'bold', tone: 'danger' })
    blocks.push({ type: 'kv', label: t('creditTicketTotal'), valueFr: money('fr', data.total), valueAr: money('ar', data.total), emphasis: 'normal', tone: 'normal' })
    if (credit.deposit > 0) {
      blocks.push({ type: 'kv', label: t('creditDeposit'), valueFr: money('fr', credit.deposit), valueAr: money('ar', credit.deposit), emphasis: 'normal', tone: 'normal' })
    }
    blocks.push({ type: 'kv', label: t('creditRemaining'), valueFr: money('fr', credit.due), valueAr: money('ar', credit.due), emphasis: 'large', tone: 'danger' })
    if (credit.deadline) {
      blocks.push({ type: 'kv', label: t('creditDeadline'), valueFr: formatDate(credit.deadline), valueAr: formatDate(credit.deadline), emphasis: 'bold', tone: 'normal' })
    }
    if (options.showBalance && credit.previousBalance != null && credit.newBalance != null) {
      blocks.push({ type: 'kv', label: t('creditPrevBalance'), valueFr: money('fr', credit.previousBalance), valueAr: money('ar', credit.previousBalance), emphasis: 'normal', tone: 'normal' })
      blocks.push({ type: 'kv', label: t('creditNewBalance'), valueFr: money('fr', credit.newBalance), valueAr: money('ar', credit.newBalance), emphasis: 'bold', tone: 'normal' })
    }
    blocks.push({ type: 'meta', label: t('creditRef'), value: data.ref })
    if (credit.payUrl) {
      blocks.push({ type: 'qr', data: credit.payUrl, caption: t('creditScan'), minModuleDots: 4 })
    }
  }

  // Scannable extras.
  if (data.kind === 'ticket' && options.showBarcode && data.ref) {
    const barcodeRef = data.ref.replace(/[^\x20-\x7E]/g, '')
    if (barcodeRef) blocks.push({ type: 'barcode', data: barcodeRef, caption: t('scanReturn') })
  }
  if (options.showDigitalQr && data.digitalUrl && data.kind === 'ticket') {
    blocks.push({ type: 'qr', data: data.digitalUrl, caption: t('digitalScan'), minModuleDots: 4 })
  }

  // Footer.
  blocks.push({ type: 'divider', arch: options.archDivider })
  const thanksFr = options.footerText?.trim() || LABELS.thanks.fr
  const thanksAr = options.footerTextAr?.trim() || LABELS.thanks.ar
  blocks.push({ type: 'center', label: { fr: thanksFr, ar: thanksAr }, size: 'md', weight: 'bold', tone: 'normal' })
  const returnFr = options.returnPolicy?.trim() || LABELS.returnPolicy.fr
  const returnAr = options.returnPolicyAr?.trim() || LABELS.returnPolicy.ar
  blocks.push({ type: 'center', label: { fr: returnFr, ar: returnAr }, size: 'sm', weight: 'normal', tone: 'muted' })
  if (options.whatsapp) {
    blocks.push({ type: 'center', label: { fr: `WhatsApp ${options.whatsapp}`, ar: `واتساب ${options.whatsapp}` }, size: 'sm', weight: 'normal', tone: 'muted' })
  }
  if (options.showPoweredBy) {
    blocks.push({ type: 'center', label: t('poweredBy'), size: 'sm', weight: 'normal', tone: 'muted' })
  }

  const hasArabic = showsAr || data.lines.some((l) => Boolean(l.nameAr))
  return { template: options.template, paperWidth: options.paperWidth, language: options.language, options, blocks, isReprint: data.reprint, hasArabic }
}

/** Select the text for a label given the language mode. Returns one or two lines. */
export function labelLines(label: LabelPair, language: ReceiptLanguage): string[] {
  if (language === 'fr') return label.fr ? [label.fr] : []
  if (language === 'ar') return [label.ar || label.fr].filter(Boolean)
  const out: string[] = []
  if (label.fr) out.push(label.fr)
  if (label.ar && label.ar !== label.fr) out.push(label.ar)
  return out
}
