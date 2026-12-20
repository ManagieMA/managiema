import { describe, expect, it } from 'vitest'
import { DEMO_QUERY_VALUE, demoSearch, isDemoSearch } from '@/lib/demo'

describe('demo query handling', () => {
  it('recognizes demo=1 in plain and combined query strings', () => {
    expect(isDemoSearch('?demo=1')).toBe(true)
    expect(isDemoSearch('?utm_source=site&demo=1&lang=fr')).toBe(true)
    expect(DEMO_QUERY_VALUE).toBe('1')
  })

  it('ignores missing or non-matching demo values', () => {
    expect(isDemoSearch('')).toBe(false)
    expect(isDemoSearch('?demo=0')).toBe(false)
    expect(isDemoSearch('?demo=true')).toBe(false)
    expect(isDemoSearch('?other=1')).toBe(false)
  })

  it('only carries the demo flag across the login redirect', () => {
    expect(demoSearch('?demo=1')).toEqual({ demo: '1' })
    expect(demoSearch('?utm_source=site&demo=1')).toEqual({ demo: '1' })
    expect(demoSearch('')).toBeUndefined()
    expect(demoSearch('?demo=0')).toBeUndefined()
  })
})
