/** Demo entry query shared by the marketing `/app` redirect and the web router. */
export const DEMO_QUERY_VALUE = '1'

export function isDemoSearch(searchStr: string): boolean {
  try {
    return new URLSearchParams(searchStr).get('demo') === DEMO_QUERY_VALUE
  } catch {
    return false
  }
}

/** Search params to preserve across redirects so `/home?demo=1` survives the login bounce. */
export function demoSearch(searchStr: string): { demo: string } | undefined {
  return isDemoSearch(searchStr) ? { demo: DEMO_QUERY_VALUE } : undefined
}
