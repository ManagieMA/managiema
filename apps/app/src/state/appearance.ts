import AsyncStorage from '@react-native-async-storage/async-storage'
import { Appearance, Platform, useColorScheme } from 'react-native'
import { create } from 'zustand'

const APPEARANCE_KEY = 'managie.appearance'

export const themeModes = ['light', 'dark', 'auto'] as const
export type ThemeMode = (typeof themeModes)[number]

interface AppearanceState {
  readonly theme: ThemeMode
  readonly ready: boolean
  initialize: () => Promise<void>
  setTheme: (theme: ThemeMode) => void
}

function isThemeMode(value: unknown): value is ThemeMode {
  return typeof value === 'string' && (themeModes as readonly string[]).includes(value)
}

function persist(theme: ThemeMode): void {
  void AsyncStorage.setItem(APPEARANCE_KEY, JSON.stringify({ theme })).catch(() => undefined)
}

let appliedTarget: 'light' | 'dark' | 'unspecified' | undefined = undefined
let pendingScheme: ReturnType<typeof setTimeout> | undefined

export function applyAppearance(theme: ThemeMode, system: 'light' | 'dark'): void {
  const resolved = theme === 'auto' ? system : theme
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    document.documentElement.dataset.theme = resolved
    document.documentElement.classList.toggle('dark', resolved === 'dark')
    return
  }
  if (Platform.OS === 'web') return
  const target = theme === 'auto' ? 'unspecified' : theme
  if (target === appliedTarget) return
  if (appliedTarget === undefined && Appearance.getColorScheme() === resolved) {
    appliedTarget = target
    return
  }
  appliedTarget = target
  if (pendingScheme !== undefined) clearTimeout(pendingScheme)
  // Defer the native override until after the first render. Calling it during mount
  // makes NativeWind's appearance listener update components that are not mounted yet.
  pendingScheme = setTimeout(() => {
    pendingScheme = undefined
    try {
      Appearance.setColorScheme(target)
    } catch {
      // Some platforms do not allow overriding the system appearance.
    }
  }, 0)
}

export function useDarkMode(): boolean {
  const system = useColorScheme() === 'dark' ? 'dark' : 'light'
  const theme = useAppearance((state) => state.theme)
  return (theme === 'auto' ? system : theme) === 'dark'
}

export const useAppearance = create<AppearanceState>((set, get) => ({
  theme: 'light',
  ready: false,

  initialize: async () => {
    if (get().ready) return
    try {
      const raw = await AsyncStorage.getItem(APPEARANCE_KEY)
      const parsed: unknown = raw === null ? null : JSON.parse(raw)
      if (typeof parsed === 'object' && parsed !== null) {
        const value = parsed as { theme?: unknown }
        set({ theme: isThemeMode(value.theme) ? value.theme : 'light' })
      }
    } catch {
      // Invalid or unavailable storage: keep the default.
    }
    set({ ready: true })
  },

  setTheme: (theme) => {
    set({ theme })
    persist(theme)
  },
}))
