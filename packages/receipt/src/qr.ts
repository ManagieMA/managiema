/** QR matrix generation (EC level M) used by the raster, HTML and PNG renderers. */
import qrcode from 'qrcode-generator'

export interface QrMatrix {
  size: number
  /** `rows[r][c] === true` means a dark module. */
  modules: boolean[][]
}

export function buildQrMatrix(text: string, errorCorrection: 'L' | 'M' | 'Q' | 'H' = 'M'): QrMatrix {
  const qr = qrcode(0, errorCorrection)
  qr.addData(text, 'Byte')
  qr.make()
  const size = qr.getModuleCount()
  const modules: boolean[][] = []
  for (let r = 0; r < size; r += 1) {
    const row: boolean[] = []
    for (let c = 0; c < size; c += 1) row.push(qr.isDark(r, c))
    modules.push(row)
  }
  return { size, modules }
}

export interface QrRasterPlan {
  /** Modules including the 4-module quiet zone on each side. */
  totalModules: number
  /** Size of one module in dots (pixels). */
  moduleDots: number
  /** Rendered QR side in dots. */
  sideDots: number
}

/**
 * Choose the module size in printer dots so the QR fits `availableDots` while
 * keeping at least `minModuleDots` (4–5 dots) for reliable scanning on thermal paper.
 * Returns null when the QR cannot fit at the minimum module size.
 */
export function planQrRaster(matrix: QrMatrix, availableDots: number, minModuleDots = 4): QrRasterPlan | null {
  const totalModules = matrix.size + 8
  const moduleDots = Math.floor(availableDots / totalModules)
  if (moduleDots < minModuleDots) return null
  // Cap the module size so the QR stays compact (~33-45 mm) and saves paper.
  const capped = Math.min(moduleDots, 8)
  return { totalModules, moduleDots: capped, sideDots: totalModules * capped }
}
