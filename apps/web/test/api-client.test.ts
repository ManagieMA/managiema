import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchBlob, MemoryTokenStore, refreshTokens } from '@managie/api-client'

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('refreshTokens single-flight', () => {
  it('shares one refresh request between concurrent callers', async () => {
    const tokens = new MemoryTokenStore()
    tokens.setTokens('old-access', 'refresh-1')
    const gate = deferred<Response>()
    const fetchMock = vi.fn(() => gate.promise)
    vi.stubGlobal('fetch', fetchMock)

    const first = refreshTokens('https://api.example', tokens)
    const second = refreshTokens('https://api.example', tokens)
    gate.resolve(
      new Response(JSON.stringify({ access_token: 'new-access', refresh_token: 'refresh-2' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    )

    await expect(Promise.all([first, second])).resolves.toEqual([true, true])
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(tokens.accessToken).toBe('new-access')
    expect(tokens.refreshToken).toBe('refresh-2')
  })

  it('keeps the refresh token on transient network errors and clears it on 4xx', async () => {
    const tokens = new MemoryTokenStore()
    tokens.setTokens('access', 'refresh-1')
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error('offline'))))
    await expect(refreshTokens('https://api.example', tokens)).resolves.toBe(false)
    expect(tokens.refreshToken).toBe('refresh-1')

    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 401 })))
    await expect(refreshTokens('https://api.example', tokens)).resolves.toBe(false)
    expect(tokens.refreshToken).toBeNull()
  })

  it('lets fetchBlob retry once after a single shared rotation', async () => {
    const tokens = new MemoryTokenStore()
    tokens.setTokens('expired', 'refresh-1')
    const calls: string[] = []
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      calls.push(url)
      if (url.endsWith('/v1/auth/refresh')) {
        return new Response(JSON.stringify({ access_token: 'fresh', refresh_token: 'refresh-2' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }
      if ((init?.headers as Record<string, string> | undefined)?.Authorization === 'Bearer fresh') {
        return new Response('ok', { status: 200 })
      }
      return new Response('{}', { status: 401 })
    })
    vi.stubGlobal('fetch', fetchMock)
    const blob = await fetchBlob('https://api.example', tokens, 'biz', '/v1/export', async () =>
      refreshTokens('https://api.example', tokens),
    )
    expect(await blob.text()).toBe('ok')
    expect(calls.filter((url) => url.endsWith('/v1/auth/refresh'))).toHaveLength(1)
  })
})
