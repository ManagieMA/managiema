import { useDarkMode } from '../state/appearance'

export const themeColors = {
  light: {
    brand: '#3A3FE4',
    brandStrong: '#2D31C4',
    icon: '#4A4F6E',
    muted: '#6B7090',
    success: '#047857',
    danger: '#B91C1C',
    warning: '#9A5B00',
    white: '#FFFFFF',
  },
  dark: {
    brand: '#8E93FF',
    brandStrong: '#7B80F0',
    icon: '#C7CEE4',
    muted: '#8A94B0',
    success: '#34D399',
    danger: '#F87171',
    warning: '#FBBF24',
    white: '#FFFFFF',
  },
} as const

export interface ThemeColors {
  readonly brand: string
  readonly brandStrong: string
  readonly icon: string
  readonly muted: string
  readonly success: string
  readonly danger: string
  readonly warning: string
  readonly white: string
}

export function useThemeColors(): ThemeColors {
  const dark = useDarkMode()
  return dark ? themeColors.dark : themeColors.light
}
