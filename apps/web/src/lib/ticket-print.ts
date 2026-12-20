/**
 * Bridge between the web app and `@managie/receipt`: maps API sale data to the shared
 * layout IR and prints through either the browser dialog (HTML/CSS) or the Tauri raster
 * ESC/POS command (`print_raster`). No business logic lives here.
 */
import {
  buildLayout,
  buildTicketData,
  defaultWidthForTemplate,
  renderReceiptHtml,
  renderText,
  rasterizeLayout,
  type ImageLoader,
  type LoadedImage,
  type PaperWidthMm,
  type RasterCanvas,
  type RasterFactory,
  type ReceiptBusiness,
  type ReceiptData,
  type ReceiptLayout,
  type ReceiptOptions,
  type TemplateId,
} from '@managie/receipt'
import { API_URL } from './api'
import { invokeTauri, isTauri } from './desktop'
import { printHtml } from './print'
import {
  receiptOptionsFromSettings,
  type DocType,
  type PrintSettings,
  type PrinterProfile,
} from './print-settings'

interface BusinessLike {
  id?: string
  name: string
  name_ar?: string | null
  address?: string | null
  city?: string | null
  phone?: string | null
  ice?: string | null
  if_number?: string | null
  rc?: string | null
  patente?: string | null
  subject_to_tva?: boolean
}

export interface SaleDetailLike {
  sale: {
    id: string
    ref_: string
    at: string
    customer_id?: string | null
    subtotal: number
    tax: number
    total: number
    paid: number
    change_due: number
    payment_method: string
  }
  lines: { name: string; quantity_milli: number; unit_price: number; tax_bp: number; net: number; tax: number; gross: number }[]
  payments: { method: string; amount: number }[]
}

export interface TicketContext {
  logoDataUrl?: string | null
  cashierName?: string | null
  customerName?: string | null
  amountDue?: number | null
  payUrl?: string | null
  deadline?: string | null
  previousBalance?: number | null
  newBalance?: number | null
  reprint?: boolean
  paymentReceipt?: { amount: number; method: string; reference?: string | null; remaining: number } | null
  kind?: 'ticket' | 'payment_receipt'
  /** Product unit resolver (kg, litre, piece) by line index. */
  unitFor?: (line: SaleDetailLike['lines'][number], index: number) => string | null
}

export function isThermalWidth(width: PaperWidthMm): boolean {
  return width === 58 || width === 80
}

/** Map business (API snake_case) to the receipt IR shape. */
export function receiptBusiness(business: BusinessLike | null | undefined, logoDataUrl?: string | null): ReceiptBusiness {
  if (!business) return { name: 'managie.ma', logoDataUrl: logoDataUrl ?? null }
  return {
    name: business.name,
    nameAr: (business as { name_ar?: string | null }).name_ar ?? null,
    address: business.address ?? null,
    city: business.city ?? null,
    phone: business.phone ?? null,
    ice: business.ice ?? null,
    ifNumber: business.if_number ?? null,
    rc: business.rc ?? null,
    patente: business.patente ?? null,
    logoDataUrl: logoDataUrl ?? null,
  }
}

export function ticketDataFromSale(detail: SaleDetailLike, business: BusinessLike | null | undefined, ctx: TicketContext = {}): ReceiptData {
  const logo = ctx.logoDataUrl ?? null
  const built = buildTicketData(detail, {
    business: business
      ? {
          name: business.name,
          name_ar: (business as { name_ar?: string | null }).name_ar ?? null,
          address: business.address ?? null,
          city: business.city ?? null,
          phone: business.phone ?? null,
          ice: business.ice ?? null,
          if_number: business.if_number ?? null,
          rc: business.rc ?? null,
          patente: business.patente ?? null,
          subject_to_tva: business.subject_to_tva ?? true,
        }
      : { name: 'managie.ma' },
    logoDataUrl: logo,
    cashierName: ctx.cashierName ?? null,
    customerName: ctx.customerName ?? null,
    amountDue: ctx.amountDue ?? null,
    payUrl: ctx.payUrl ?? null,
    deadline: ctx.deadline ?? null,
    previousBalance: ctx.previousBalance ?? null,
    newBalance: ctx.newBalance ?? null,
    reprint: ctx.reprint ?? false,
    paymentReceipt: ctx.paymentReceipt ?? null,
    kind: ctx.kind ?? 'ticket',
    ...(ctx.unitFor
      ? {
          unitFor: (line: { name: string; quantity_milli: number; unit_price: number; tax_bp: number; net: number; tax: number; gross: number }) => {
            const index = detail.lines.findIndex((l) => l.name === line.name && l.quantity_milli === line.quantity_milli && l.unit_price === line.unit_price)
            return index >= 0 ? (ctx.unitFor ? ctx.unitFor(detail.lines[index] as SaleDetailLike['lines'][number], index) : null) : null
          },
        }
      : {}),
  })
  // Amount due override: when the server says 0 (fully paid), never show a credit block.
  if (ctx.amountDue === 0) built.amountDue = 0
  return built
}

export function layoutForTicket(
  data: ReceiptData,
  settings: PrintSettings,
  docType: DocType = 'ticket',
  paperWidth?: PaperWidthMm,
  templateOverride?: TemplateId,
): ReceiptLayout {
  const options = receiptOptionsFromSettings(settings, docType, paperWidth)
  if (templateOverride) {
    options.template = templateOverride
    if (!paperWidth) options.paperWidth = defaultWidthForTemplate(templateOverride)
  }
  return buildLayout(data, options)
}

// ---- Browser canvas raster factory (for the Tauri raster printer path) ----

function browserFactory(): RasterFactory {
  return (width, height): RasterCanvas => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('canvas 2d unavailable')
    return {
      width,
      height,
      ctx: ctx as unknown as import('@managie/receipt').RasterContext,
      toPng: () => new Uint8Array(),
    }
  }
}

const browserImageLoader: ImageLoader = async (dataUrl: string): Promise<LoadedImage | null> => {
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = dataUrl
    await new Promise<void>((resolve, reject) => {
      if (img.complete && img.naturalWidth > 0) return resolve()
      img.onload = () => resolve()
      img.onerror = () => reject(new Error('logo load failed'))
    })
    return { width: img.naturalWidth, height: img.naturalHeight, source: img }
  } catch {
    return null
  }
}

export interface PrintLayoutOptions {
  /** Paper width override (uses the active profile when omitted). */
  paperWidth?: PaperWidthMm
  profile?: PrinterProfile | null
  openDrawer?: boolean
  copies?: number
}

/**
 * Print a receipt layout: thermal profiles on desktop use the 1-bit raster path so
 * Arabic shaping/RTL and QR modules are exact; everything else uses the OS print dialog.
 */
export async function printLayout(layout: ReceiptLayout, options: PrintLayoutOptions = {}): Promise<'raster' | 'dialog'> {
  const profile = options.profile ?? null
  const width = options.paperWidth ?? profile?.paperWidth ?? layout.paperWidth
  const thermal = isThermalWidth(width)
  if (profile && thermal && profile.mode === 'raster' && isTauri()) {
    const dots = profile.printableDots > 0 ? Math.min(profile.printableDots, 832) : undefined
    const result = await rasterizeLayout(layout, {
      ...(dots ? { widthDots: dots } : {}),
      factory: browserFactory(),
      imageLoader: browserImageLoader,
    })
    await invokeTauri<number>('print_raster', {
      target: profile.target,
      image: { width: result.width, height: result.height, data_base64: result.dataBase64 },
      cut: profile.cut,
      openDrawer: options.openDrawer ?? false,
      drawer_pin: profile.drawerPin === 1 ? 1 : 0,
      drawer_on_ms: profile.drawerPulseMs,
      drawer_off_ms: Math.max(120, profile.drawerPulseMs * 4),
      copies: options.copies ?? profile.copies,
    })
    return 'raster'
  }
  const html = renderReceiptHtml(layout, { widthMm: width })
  await printHtml(html)
  return 'dialog'
}

/** Plain-text version (SMS / WhatsApp / clipboard fallback). */
export function ticketText(layout: ReceiptLayout): string {
  return renderText(layout)
}

/** Render the receipt as a standalone HTML document (previews, dialogs). */
export function ticketFragmentHtml(layout: ReceiptLayout, widthMm?: PaperWidthMm): string {
  return renderReceiptHtml(layout, { standalone: false, widthMm: widthMm ?? layout.paperWidth })
}

/** Render the receipt as PNG (share sheet) using the same rasterizer as thermal printing. */
export async function ticketPngDataUrl(layout: ReceiptLayout, widthDots?: number): Promise<string> {
  const canvases: HTMLCanvasElement[] = []
  const factory: RasterFactory = (width, height) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('canvas 2d unavailable')
    canvases.push(canvas)
    return { width, height, ctx: ctx as unknown as import('@managie/receipt').RasterContext, toPng: () => new Uint8Array() }
  }
  await rasterizeLayout(layout, { ...(widthDots ? { widthDots } : {}), factory, imageLoader: browserImageLoader })
  const tall = canvases.filter((c) => c.height > 64)
  const target = tall[tall.length - 1] ?? canvases[canvases.length - 1]
  return target ? target.toDataURL('image/png') : ''
}

export type { ReceiptData, ReceiptLayout, ReceiptOptions }

let payConfigCache: Promise<{ pay_url: string; mock_enabled: boolean }> | null = null

/** Public pay page base URL (configured server-side via PUBLIC_PAY_URL). */
export function getPayConfig(): Promise<{ pay_url: string; mock_enabled: boolean }> {
  payConfigCache ??= fetch(`${API_URL}/v1/pay-config`)
    .then(async (res) => {
      if (!res.ok) throw new Error('pay config unavailable')
      return (await res.json()) as { pay_url: string; mock_enabled: boolean }
    })
    .catch((err) => {
      payConfigCache = null
      throw err
    })
  return payConfigCache
}
