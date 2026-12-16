import { describe, expect, it } from 'vitest'
import { contrastRatio } from '../src/contrast'
import { colors } from '../src/tokens'

const bodyPairs = [
  ['ink', 'white', 18.2],
  ['ink', 'mist', 16.7],
  ['white', 'ink', 18.2],
  ['white', 'blue.500', 7.0],
  ['blue.500', 'white', 7.0],
  ['blue.500', 'mist', 6.4],
  ['white', 'blue.600', 8.9],
  ['text2', 'white', 8.0],
  ['text2', 'mist', 7.3],
  ['textMuted', 'white', 4.8],
  ['saffron', 'ink', 9.95],
  ['textOnDark', 'ink', 15.8],
  ['textOnDark2', 'ink', 8.9],
  ['linkOnDark', 'ink', 7.7],
  ['amberText', 'white', 5.4],
] as const

function resolveColor(path: string): string {
  const segments = path.split('.')
  let current: unknown = colors
  for (const segment of segments) {
    if (typeof current !== 'object' || current === null || !(segment in current)) {
      throw new Error(`Unknown colour token: ${path}`)
    }
    current = (current as Record<string, unknown>)[segment]
  }
  if (typeof current !== 'string') throw new Error(`Colour token is not a string: ${path}`)
  return current
}

describe('brand contrast', () => {
  it.each(bodyPairs)('%s on %s meets AA body text', (foreground, background, documented) => {
    const ratio = contrastRatio(resolveColor(foreground), resolveColor(background))
    expect(ratio).toBeGreaterThanOrEqual(4.5)
    expect(ratio).toBeCloseTo(documented, 1)
  })

  it('never uses the forbidden saffron-on-white pair', () => {
    expect(contrastRatio(colors.saffron, colors.white)).toBeLessThan(4.5)
  })

  it('never uses the forbidden blue-500-on-ink pair as text', () => {
    expect(contrastRatio(colors.blue['500'], colors.ink)).toBeLessThan(4.5)
  })
})
