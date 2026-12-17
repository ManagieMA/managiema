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

/** Print receipt lines on a thermal printer through the Tauri shell (ESC/POS). */
export async function printEscPos(lines: string[], options?: { openDrawer?: boolean; cut?: boolean; target?: string | undefined }): Promise<number> {
  const target = options?.target ?? getPrinterTarget()
  if (!target) throw new Error('Aucune imprimante configurée (Paramètres → Apparence → Imprimante ESC/POS).')
  return invokeTauri<number>('print_escpos', {
    target,
    lines,
    openDrawer: options?.openDrawer ?? false,
    cut: options?.cut ?? true,
    codepage: 'cp1252',
  })
}
