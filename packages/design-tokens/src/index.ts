import tokens from '../tokens.json'

export { tokens }
export type DesignTokens = typeof tokens

export type ThemeMode = 'light' | 'dark'

export interface ThemeColors {
  bg: string
  surface: string
  surfaceAlt: string
  text: string
  text2: string
  textMuted: string
  border: string
  primary: string
  primaryHover: string
  onPrimary: string
  accent: string
  link: string
  success: string
  successBg: string
  danger: string
  dangerBg: string
  warning: string
  warningBg: string
  infoBg: string
  shadow: string
}

export const themes: Record<ThemeMode, ThemeColors> = {
  light: tokens.light,
  dark: tokens.dark,
}

export const palette = tokens.colors
export const radius = tokens.radius
export const spacing = tokens.spacing
export const motion = tokens.motion
export const typography = tokens.typography

/** Flat map of CSS custom properties for a theme (used by RN and tests). */
export function themeVars(mode: ThemeMode): Record<string, string> {
  const c = themes[mode]
  return {
    '--m-bg': c.bg,
    '--m-surface': c.surface,
    '--m-surface-alt': c.surfaceAlt,
    '--m-text': c.text,
    '--m-text-2': c.text2,
    '--m-text-muted': c.textMuted,
    '--m-border': c.border,
    '--m-primary': c.primary,
    '--m-primary-hover': c.primaryHover,
    '--m-on-primary': c.onPrimary,
    '--m-accent': c.accent,
    '--m-link': c.link,
    '--m-success': c.success,
    '--m-success-bg': c.successBg,
    '--m-danger': c.danger,
    '--m-danger-bg': c.dangerBg,
    '--m-warning': c.warning,
    '--m-warning-bg': c.warningBg,
    '--m-info-bg': c.infoBg,
    '--m-shadow': c.shadow,
  }
}
