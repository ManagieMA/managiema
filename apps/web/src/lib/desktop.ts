// Bridge to the Tauri desktop shell. When the web app runs in a normal browser
// or as a PWA, every helper here is a no-op so callers can check `isTauri()`.

interface TauriGlobal {
  core?: { invoke: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T> }
}

declare global {
  interface Window {
    __TAURI__?: TauriGlobal
    __TAURI_INTERNALS__?: unknown
  }
}

export function isTauri(): boolean {
  return typeof window !== 'undefined' && (Boolean(window.__TAURI__) || Boolean(window.__TAURI_INTERNALS__))
}

export async function invokeTauri<T = unknown>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const invoke = window.__TAURI__?.core?.invoke
  if (!invoke) throw new Error('desktop bridge unavailable')
  return invoke<T>(cmd, args)
}

export interface RuntimeConfig {
  api_url: string
  platform: string
  version: string
}

export async function getRuntimeConfig(): Promise<RuntimeConfig | null> {
  if (!isTauri()) return null
  try {
    return await invokeTauri<RuntimeConfig>('runtime_config')
  } catch {
    return null
  }
}

const PRINTER_KEY = 'managie.printer'

export function getPrinterTarget(): string {
  try {
    return localStorage.getItem(PRINTER_KEY) ?? ''
  } catch {
    return ''
  }
}

export function setPrinterTarget(target: string): void {
  try {
    if (target.trim()) localStorage.setItem(PRINTER_KEY, target.trim())
    else localStorage.removeItem(PRINTER_KEY)
  } catch {
    // storage unavailable: ignore
  }
}

export type PrinterCodepage = 'cp1252' | 'cp864' | 'cp852'

/** 1-bit packed MSB-first row-major monochrome raster expected by `print_escpos`. */
export interface EscPosLogo {
  width: number
  height: number
  data_base64: string
}

/** Convert any logo data URL into a packed 1-bit raster for ESC/POS `GS v 0`. */
export async function rasterizeLogo(dataUrl: string, maxWidth = 384, maxHeight = 160): Promise<EscPosLogo | null> {
  if (typeof document === 'undefined' || !dataUrl) return null
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = dataUrl
    await new Promise<void>((resolve, reject) => {
      if (img.complete && img.naturalWidth > 0) return resolve()
      img.onload = () => resolve()
      img.onerror = () => reject(new Error('image load failed'))
    })
    const naturalWidth = img.naturalWidth || img.width
    const naturalHeight = img.naturalHeight || img.height
    if (!naturalWidth || !naturalHeight) return null
    const scale = Math.min(1, maxWidth / naturalWidth, maxHeight / naturalHeight)
    const width = Math.max(1, Math.min(Math.round(maxWidth), Math.round(naturalWidth * scale)))
    const height = Math.max(1, Math.min(Math.round(maxHeight), Math.round(naturalHeight * scale)))
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return null
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, width, height)
    ctx.drawImage(img, 0, 0, width, height)
    const { data } = ctx.getImageData(0, 0, width, height)
    const widthBytes = Math.ceil(width / 8)
    const packed = new Uint8Array(widthBytes * height)
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const index = (y * width + x) * 4
        const r = data[index] ?? 255
        const g = data[index + 1] ?? 255
        const b = data[index + 2] ?? 255
        const a = data[index + 3] ?? 255
        const luminance = 0.299 * r + 0.587 * g + 0.114 * b
        // A pixel is printed (black) when it is opaque and dark enough.
        const black = a > 128 && luminance < 170
        const byteIndex = y * widthBytes + (x >> 3)
        if (black) packed[byteIndex] = (packed[byteIndex] ?? 0) | (0x80 >> (x & 7))
      }
    }
    let binary = ''
    for (let i = 0; i < packed.length; i += 1) binary += String.fromCharCode(packed[i] ?? 0)
    return { width, height, data_base64: btoa(binary) }
  } catch {
    return null
  }
}

export interface PrintEscPosOptions {
  openDrawer?: boolean
  cut?: boolean
  target?: string | undefined
  codepage?: PrinterCodepage
  logo?: EscPosLogo | null
}

/** Print receipt lines on a thermal printer through the Tauri shell (ESC/POS). */
export async function printEscPos(lines: string[], options?: PrintEscPosOptions): Promise<number> {
  const target = options?.target ?? getPrinterTarget()
  if (!target) throw new Error('Aucune imprimante configurée (Paramètres → Apparence → Imprimante ESC/POS).')
  return invokeTauri<number>('print_escpos', {
    target,
    lines,
    openDrawer: options?.openDrawer ?? false,
    cut: options?.cut ?? true,
    codepage: options?.codepage ?? 'cp1252',
    logo: options?.logo ?? null,
  })
}

/** Trigger the cash drawer without printing a receipt. */
export async function openCashDrawer(target?: string): Promise<number> {
  const resolved = target ?? getPrinterTarget()
  if (!resolved) throw new Error('Aucune imprimante configurée.')
  return invokeTauri<number>('open_cash_drawer', { target: resolved })
}
