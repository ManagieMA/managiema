import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { Platform, useColorScheme } from 'react-native'
import { tokens, type ThemeColors } from '@managie/design-tokens'
import { useTheme as useNativeTheme } from '@managie/ui-native'

export type ThemeMode = 'light' | 'dark' | 'system'
export type ResolvedTheme = 'light' | 'dark'

const STORAGE_KEY = 'managie.mobile.theme'

function numericScale(source: Record<string, string>): Record<string, number> {
  return Object.fromEntries(Object.entries(source).map(([key, value]) => [key, Number.parseFloat(value)]))
}

export const radius = numericScale(tokens.radius) as { sm: number; md: number; lg: number; xl: number; pill: number }
export const spacing = numericScale(tokens.spacing) as Record<string, number>

interface ThemeApi {
  mode: ThemeMode
  resolved: ResolvedTheme
  setMode: (mode: ThemeMode) => void
  colors: ThemeColors
  radius: typeof radius
  spacing: typeof spacing
}

const ThemeContext = createContext<ThemeApi | null>(null)

function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'light' || value === 'dark' || value === 'system'
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme() === 'dark' ? 'dark' : 'light'
  const [mode, setModeState] = useState<ThemeMode>('system')
  const [ready, setReady] = useState(false)

  useEffect(() => {
    void (async () => {
      try {
        const stored = await AsyncStorage.getItem(STORAGE_KEY)
        if (isThemeMode(stored)) setModeState(stored)
      } catch {
        // keep the default mode
      } finally {
        setReady(true)
      }
    })()
  }, [])

  const resolved: ResolvedTheme = mode === 'system' ? system : mode
  const { colors } = useNativeTheme(resolved)

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.documentElement.dataset.theme = resolved
      document.documentElement.style.colorScheme = resolved
      const meta = document.querySelector('meta[name="theme-color"]')
      if (meta) meta.setAttribute('content', resolved === 'dark' ? '#0B0D12' : '#3A3FE4')
    }
  }, [resolved])

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next)
    void AsyncStorage.setItem(STORAGE_KEY, next).catch(() => undefined)
  }, [])

  const value = useMemo<ThemeApi>(() => ({ mode, resolved, setMode, colors, radius, spacing }), [mode, resolved, setMode, colors])

  if (!ready) return null
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useAppTheme(): ThemeApi {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useAppTheme must be used inside ThemeProvider')
  return ctx
}
