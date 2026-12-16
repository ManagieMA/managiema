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
    brand: '#A5A9FF',
    brandStrong: '#8E93F5',
    icon: '#C7CEE1',
    muted: '#9AA3BB',
    success: '#3DD68C',
    danger: '#FB7185',
    warning: '#FBBF24',
    white: '#F5F7FC',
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
