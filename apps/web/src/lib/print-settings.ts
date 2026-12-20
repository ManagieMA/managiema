/**
 * Printing preferences for the web/POS app.
 * Business-wide defaults live in `businesses.print_settings` (synced); the default printer
 * per device and offline-generated pay tokens live in localStorage only.
 */
import {
  defaultWidthForTemplate,
  type FontSize,
  type PaperWidthMm,
  type ReceiptLanguage,
  type ReceiptOptions,
  type TemplateId,
} from '@managie/receipt'

export type DocType = 'ticket' | 'payment_receipt' | 'invoice' | 'quote' | 'delivery_note'
export type PrinterConnection = 'os' | 'lan' | 'usb' | 'bluetooth'
export type PrinterMode = 'raster' | 'text'
export type AutoPrint = 'always' | 'ask' | 'never'

export interface PrinterProfile {
  id: string
  name: string
  connection: PrinterConnection
  /** `tcp://host:port`, `usb://VID:PID`, `/dev/ttyUSB0` or empty for the OS dialog. */
  target: string
  paperWidth: PaperWidthMm
  dpi: number
  printableDots: number
  mode: PrinterMode
  cut: boolean
  drawerPin: 0 | 1
  drawerPulseMs: number
  density: 'light' | 'normal' | 'dark'
  copies: number
}

export interface PrintSettings {
  profiles: PrinterProfile[]
  businessFallbackId: string | null
  templates: Record<DocType, TemplateId>
  language: ReceiptLanguage
  fontSize: FontSize
  showLogo: boolean
  showLegal: boolean
  showTva: boolean
  showPayments: boolean
  showTendered: boolean
  showBarcode: boolean
  showDigitalQr: boolean
  showPoweredBy: boolean
  showBalance: boolean
  archDivider: boolean
  footerText: string
  footerTextAr: string
  returnPolicy: string
  returnPolicyAr: string
  autoPrint: AutoPrint
  autoDrawer: boolean
}

export const DEFAULT_PRINT_SETTINGS: PrintSettings = {
  profiles: [],
  businessFallbackId: null,
  templates: { ticket: 'classique', payment_receipt: 'classique', invoice: 'detaille', quote: 'detaille', delivery_note: 'detaille' },
  language: 'fr',
  fontSize: 'normal',
  showLogo: true,
  showLegal: true,
  showTva: true,
  showPayments: true,
  showTendered: true,
  showBarcode: true,
  showDigitalQr: true,
  showPoweredBy: true,
  showBalance: false,
  archDivider: true,
  footerText: 'Merci de votre visite',
  footerTextAr: 'شكرا لزيارتكم',
  returnPolicy: '',
  returnPolicyAr: '',
  autoPrint: 'ask',
  autoDrawer: true,
}

export const DOC_TYPES: DocType[] = ['ticket', 'payment_receipt', 'invoice', 'quote', 'delivery_note']
export const PAPER_WIDTHS: PaperWidthMm[] = [58, 80, 148, 210]
export const TEMPLATES: TemplateId[] = ['classique', 'compact', 'detaille']

export function dotsForPaper(width: PaperWidthMm, dpi = 203): number {
  if (width === 58) return 384
  if (width === 80) return 576
  return Math.round((width / 25.4) * dpi)
}

export function newPrinterProfile(partial: Partial<PrinterProfile> = {}): PrinterProfile {
  const paperWidth = partial.paperWidth ?? 80
  const id = partial.id ?? (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `p-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)
  return {
    id,
    name: partial.name ?? '',
    connection: partial.connection ?? 'os',
    target: partial.target ?? '',
    paperWidth,
    dpi: partial.dpi ?? 203,
    printableDots: partial.printableDots ?? dotsForPaper(paperWidth, partial.dpi ?? 203),
    mode: partial.mode ?? 'raster',
    cut: partial.cut ?? true,
    drawerPin: partial.drawerPin ?? 0,
    drawerPulseMs: partial.drawerPulseMs ?? 120,
    density: partial.density ?? 'normal',
    copies: Math.min(5, Math.max(1, partial.copies ?? 1)),
  }
}

function obj(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}
function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}
function str(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback
}
function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback
}
function paperWidthOf(value: unknown, fallback: PaperWidthMm): PaperWidthMm {
  return value === 58 || value === 80 || value === 148 || value === 210 ? value : fallback
}

/** Parse the synced JSON blob defensively and fill defaults. */
export function parsePrintSettings(raw: unknown): PrintSettings {
  const src = obj(raw)
  const defaults = DEFAULT_PRINT_SETTINGS
  const profileList = Array.isArray(src.profiles) ? src.profiles : []
  const profiles: PrinterProfile[] = profileList.map((entry, index) => {
    const p = obj(entry)
    const paperWidth = paperWidthOf(p.paperWidth, 80)
    const base = newPrinterProfile({
      name: str(p.name, `Imprimante ${index + 1}`),
      connection: oneOf(p.connection, ['os', 'lan', 'usb', 'bluetooth'] as const, 'os'),
      target: str(p.target, ''),
      paperWidth,
    })
    return {
      ...base,
      id: str(p.id, base.id),
      dpi: typeof p.dpi === 'number' && p.dpi > 0 ? p.dpi : base.dpi,
      printableDots: typeof p.printableDots === 'number' && p.printableDots > 0 ? p.printableDots : base.printableDots,
      mode: oneOf(p.mode, ['raster', 'text'] as const, 'raster'),
      cut: bool(p.cut, true),
      drawerPin: p.drawerPin === 1 ? 1 : 0,
      drawerPulseMs: typeof p.drawerPulseMs === 'number' ? Math.min(500, Math.max(20, p.drawerPulseMs)) : 120,
      density: oneOf(p.density, ['light', 'normal', 'dark'] as const, 'normal'),
      copies: typeof p.copies === 'number' ? Math.min(5, Math.max(1, Math.round(p.copies))) : 1,
    }
  })
  const tplSrc = obj(src.templates)
  const templates: Record<DocType, TemplateId> = {
    ticket: oneOf(tplSrc.ticket, TEMPLATES, defaults.templates.ticket),
    payment_receipt: oneOf(tplSrc.payment_receipt, TEMPLATES, defaults.templates.payment_receipt),
    invoice: oneOf(tplSrc.invoice, TEMPLATES, defaults.templates.invoice),
    quote: oneOf(tplSrc.quote, TEMPLATES, defaults.templates.quote),
    delivery_note: oneOf(tplSrc.delivery_note, TEMPLATES, defaults.templates.delivery_note),
  }
  const fallbackId = typeof src.businessFallbackId === 'string' && profiles.some((p) => p.id === src.businessFallbackId) ? src.businessFallbackId : null
  return {
    profiles,
    businessFallbackId: fallbackId,
    templates,
    language: oneOf(src.language, ['fr', 'ar', 'bi'] as const, defaults.language),
    fontSize: oneOf(src.fontSize, ['normal', 'large'] as const, defaults.fontSize),
    showLogo: bool(src.showLogo, defaults.showLogo),
    showLegal: bool(src.showLegal, defaults.showLegal),
    showTva: bool(src.showTva, defaults.showTva),
    showPayments: bool(src.showPayments, defaults.showPayments),
    showTendered: bool(src.showTendered, defaults.showTendered),
    showBarcode: bool(src.showBarcode, defaults.showBarcode),
    showDigitalQr: bool(src.showDigitalQr, defaults.showDigitalQr),
    showPoweredBy: bool(src.showPoweredBy, defaults.showPoweredBy),
    showBalance: bool(src.showBalance, defaults.showBalance),
    archDivider: bool(src.archDivider, defaults.archDivider),
    footerText: str(src.footerText, defaults.footerText),
    footerTextAr: str(src.footerTextAr, defaults.footerTextAr),
    returnPolicy: str(src.returnPolicy, defaults.returnPolicy),
    returnPolicyAr: str(src.returnPolicyAr, defaults.returnPolicyAr),
    autoPrint: oneOf(src.autoPrint, ['always', 'ask', 'never'] as const, defaults.autoPrint),
    autoDrawer: bool(src.autoDrawer, defaults.autoDrawer),
  }
}

/** Serialize only business-wide settings (no device-local state). */
export function serializePrintSettings(settings: PrintSettings): Record<string, unknown> {
  return { ...settings }
}

export function receiptOptionsFromSettings(settings: PrintSettings, docType: DocType, paperWidth?: PaperWidthMm): Partial<ReceiptOptions> {
  const template = settings.templates[docType]
  const width = paperWidth ?? defaultWidthForTemplate(template)
  return {
    template,
    paperWidth: width,
    language: settings.language,
    fontSize: settings.fontSize,
    showLogo: settings.showLogo,
    showLegal: settings.showLegal,
    showTva: settings.showTva,
    showPayments: settings.showPayments,
    showTendered: settings.showTendered,
    showBarcode: settings.showBarcode,
    showDigitalQr: settings.showDigitalQr,
    showPoweredBy: settings.showPoweredBy,
    showBalance: settings.showBalance,
    archDivider: settings.archDivider,
    footerText: settings.footerText.trim() || null,
    footerTextAr: settings.footerTextAr.trim() || null,
    returnPolicy: settings.returnPolicy.trim() || null,
    returnPolicyAr: settings.returnPolicyAr.trim() || null,
  }
}

// ---- Device-local storage ----

const DEVICE_KEY = 'managie.print.device'
const PAY_LINKS_KEY = 'managie.payLinks'

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // storage unavailable: preferences stay in memory for this session
  }
}

export function getDeviceDefaultProfileId(businessId: string | null | undefined): string | null {
  if (!businessId) return null
  const map = readJson<Record<string, string>>(DEVICE_KEY, {})
  return map[businessId] ?? null
}

export function setDeviceDefaultProfileId(businessId: string | null | undefined, profileId: string | null): void {
  if (!businessId) return
  const map = readJson<Record<string, string>>(DEVICE_KEY, {})
  if (profileId) map[businessId] = profileId
  else delete map[businessId]
  writeJson(DEVICE_KEY, map)
}

/** Device default wins, then the business fallback, then the first profile. */
export function resolveActiveProfile(settings: PrintSettings, businessId: string | null | undefined): PrinterProfile | null {
  const deviceId = getDeviceDefaultProfileId(businessId)
  return (
    settings.profiles.find((p) => p.id === deviceId) ??
    settings.profiles.find((p) => p.id === settings.businessFallbackId) ??
    settings.profiles[0] ??
    null
  )
}

export interface StoredPayLink {
  token: string
  url: string
  /** true when the token was generated offline and not yet confirmed by the server. */
  offline?: boolean
}

export function savePayLink(businessId: string | null | undefined, saleId: string, link: StoredPayLink): void {
  if (!businessId) return
  const all = readJson<Record<string, Record<string, StoredPayLink>>>(PAY_LINKS_KEY, {})
  const bucket = all[businessId] ?? {}
  bucket[saleId] = link
  all[businessId] = bucket
  writeJson(PAY_LINKS_KEY, all)
}

export function getPayLink(businessId: string | null | undefined, saleId: string): StoredPayLink | null {
  if (!businessId) return null
  const all = readJson<Record<string, Record<string, StoredPayLink>>>(PAY_LINKS_KEY, {})
  return all[businessId]?.[saleId] ?? null
}

const BASE62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'

/** 22 base62 chars ≈ 131 bits from the browser CSPRNG (unbiased rejection sampling). */
export function generatePayToken(): string {
  const bytes = new Uint8Array(22)
  crypto.getRandomValues(bytes)
  let out = ''
  for (let i = 0; i < bytes.length; i += 1) {
    let b = bytes[i] ?? 0
    while (b >= 248) {
      const extra = new Uint8Array(1)
      crypto.getRandomValues(extra)
      b = extra[0] ?? 0
    }
    out += BASE62[b % 62]
  }
  return out
}
