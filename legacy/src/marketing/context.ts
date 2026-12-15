import { createContext, useContext } from 'react'
import type { Locale } from './content'
import type { Messages } from './i18n'

export type AppCtx = {
  locale: Locale
  t: Messages
  /** Path after the locale prefix, e.g. '' or '/tools'. */
  rest: string
  path: string
  navigate: (to: string) => void
}

export const AppContext = createContext<AppCtx | null>(null)

export function useApp(): AppCtx {
  const value = useContext(AppContext)
  if (!value) throw new Error('AppContext is missing')
  return value
}
