/// <reference path="./schema.d.ts" />
/**
 * Typed API client generated from the Rust OpenAPI document.
 * - Adds `Authorization: Bearer <token>` and `X-Business-Id` from the session store.
 * - Adds an `Idempotency-Key` on POST requests that are not auth calls.
 * - Rotates the refresh token once on 401 and retries the request.
 * - Maps RFC 9457 problem+json bodies to `ApiError`.
 */
import createClient, { type Middleware } from 'openapi-fetch'
import type { components, paths } from './schema'

export type { components, paths }
export type Schemas = components['schemas']
export type ApiClient = ReturnType<typeof createClient<paths>>

export interface Problem {
  type?: string
  title?: string
  status?: number
  code?: string
  detail?: string
  request_id?: string
}

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly detail: string
  readonly requestId: string | undefined

  constructor(status: number, code: string, detail: string, requestId?: string) {
    super(detail)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.detail = detail
    this.requestId = requestId
  }

  static from(status: number, body: unknown, requestId?: string): ApiError {
    let problem: Problem | null = null
    if (typeof body === 'object' && body !== null) problem = body as Problem
    const code = problem?.code ?? (status === 0 ? 'network_error' : `http_${status}`)
    const detail = problem?.detail ?? problem?.title ?? (status === 0 ? 'Réseau indisponible' : `Erreur ${status}`)
    return new ApiError(status, code, detail, problem?.request_id ?? requestId)
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError
}

export interface TokenStore {
  accessToken: string | null
  refreshToken: string | null
  setTokens(access: string | null, refresh: string | null): void
}

/** In-memory tokens (used by tests and SSR). */
export class MemoryTokenStore implements TokenStore {
  accessToken: string | null = null
  refreshToken: string | null = null

  setTokens(access: string | null, refresh: string | null): void {
    this.accessToken = access
    this.refreshToken = refresh
  }
}

export interface ApiClientOptions {
  baseUrl: string
  tokens: TokenStore
  getBusinessId?: () => string | null
  /** Called when refresh fails and the session is gone. */
  onSessionExpired?: () => void
  fetch?: typeof fetch
}

const AUTH_PATHS = new Set([
  '/v1/auth/login',
  '/v1/auth/register',
  '/v1/auth/refresh',
  '/v1/auth/logout',
  '/v1/auth/demo',
])

function newIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`
}

export function createApi(options: ApiClientOptions): ApiClient {
  const baseUrl = options.baseUrl.replace(/\/+$/, '')
  const doFetch = options.fetch ?? fetch
  let refreshing: Promise<boolean> | null = null

  async function refreshSession(): Promise<boolean> {
    if (refreshing) return refreshing
    const refreshToken = options.tokens.refreshToken
    if (!refreshToken) return false
    refreshing = (async () => {
      try {
        const res = await doFetch(`${baseUrl}/v1/auth/refresh`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'idempotency-key': newIdempotencyKey() },
          body: JSON.stringify({ refresh_token: refreshToken }),
        })
        if (res.ok) {
          const data = (await res.json()) as { access_token: string; refresh_token: string }
          options.tokens.setTokens(data.access_token, data.refresh_token)
          return true
        }
        // Only clear credentials when the refresh token is definitively invalid.
        if (res.status >= 400 && res.status < 500) {
          options.tokens.setTokens(null, null)
          options.onSessionExpired?.()
        }
        return false
      } catch {
        // Network failure: keep the refresh token so a later attempt can succeed.
        return false
      } finally {
        refreshing = null
      }
    })()
    return refreshing
  }

  const middleware: Middleware = {
    onRequest({ request }) {
      const path = new URL(request.url).pathname
      const access = options.tokens.accessToken
      if (access && !request.headers.has('Authorization')) request.headers.set('Authorization', `Bearer ${access}`)
      const businessId = options.getBusinessId?.() ?? null
      if (businessId && !AUTH_PATHS.has(path) && !request.headers.has('X-Business-Id')) {
        request.headers.set('X-Business-Id', businessId)
      }
      if (request.method === 'POST' && !AUTH_PATHS.has(path) && !request.headers.has('Idempotency-Key')) {
        request.headers.set('Idempotency-Key', newIdempotencyKey())
      }
      request.headers.set('Accept', 'application/json')
      return request
    },
    async onResponse({ request, response }) {
      const path = new URL(request.url).pathname
      if (response.status !== 401 || AUTH_PATHS.has(path)) return response
      const ok = await refreshSession()
      if (!ok) return response
      const access = options.tokens.accessToken
      if (!access) return response
      // Keep the original Idempotency-Key so a retried write is deduplicated server-side.
      const headers = new Headers(request.headers)
      headers.set('Authorization', `Bearer ${access}`)
      const body = request.method === 'GET' || request.method === 'HEAD' ? undefined : await request.clone().text()
      try {
        return await doFetch(request.url, {
          method: request.method,
          headers,
          ...(body !== undefined ? { body } : {}),
        })
      } catch {
        throw new ApiError(0, 'network_error', 'Réseau indisponible')
      }
    },
    onError({ error }) {
      if (error instanceof ApiError) return error
      return new ApiError(0, 'network_error', 'Réseau indisponible')
    },
  }

  const client = createClient<paths>({ baseUrl, fetch: doFetch })
  client.use(middleware)
  return client
}

export interface ApiResult<T> {
  data?: T
  error?: unknown
  response: Response
}

/** Return the success payload or throw a typed ApiError. */
export function unwrap<T>(result: ApiResult<T>): T {
  if (result.response.ok && result.error === undefined) return result.data as T
  throw ApiError.from(result.response.status, result.error, result.response.headers.get('x-request-id') ?? undefined)
}

const refreshedByStore = new WeakMap<TokenStore, { refreshToken: string; promise: Promise<boolean> }>()

/**
 * Refresh the access token once. Concurrent callers sharing a token store and refresh token
 * await the same request so token rotation cannot race. Does not clear tokens on transient
 * network/5xx failures.
 */
export async function refreshTokens(baseUrl: string, tokens: TokenStore): Promise<boolean> {
  const refreshToken = tokens.refreshToken
  if (!refreshToken) return false
  const existing = refreshedByStore.get(tokens)
  if (existing && existing.refreshToken === refreshToken) return existing.promise
  const promise = (async () => {
    try {
      const res = await fetch(`${baseUrl.replace(/\/+$/, '')}/v1/auth/refresh`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ refresh_token: refreshToken }),
      })
      if (res.ok) {
        const data = (await res.json()) as { access_token: string; refresh_token: string }
        tokens.setTokens(data.access_token, data.refresh_token)
        return true
      }
      if (res.status >= 400 && res.status < 500) tokens.setTokens(null, null)
      return false
    } catch {
      return false
    }
  })()
  const entry = { refreshToken, promise }
  refreshedByStore.set(tokens, entry)
  try {
    return await promise
  } finally {
    if (refreshedByStore.get(tokens) === entry) refreshedByStore.delete(tokens)
  }
}

/** Fetch a binary/text response (PDF, CSV exports, logos) or throw ApiError. */
export async function fetchBlob(
  baseUrl: string,
  tokens: TokenStore,
  businessId: string | null,
  path: string,
  onUnauthorized?: () => Promise<boolean>,
): Promise<Blob> {
  const url = `${baseUrl.replace(/\/+$/, '')}${path}`
  async function request(): Promise<Response> {
    const headers: Record<string, string> = {}
    if (tokens.accessToken) headers['Authorization'] = `Bearer ${tokens.accessToken}`
    if (businessId) headers['X-Business-Id'] = businessId
    try {
      return await fetch(url, { headers })
    } catch {
      throw new ApiError(0, 'network_error', 'Réseau indisponible')
    }
  }
  let res = await request()
  if (res.status === 401 && onUnauthorized && (await onUnauthorized())) {
    res = await request()
  }
  if (!res.ok) {
    let body: unknown = null
    try {
      body = await res.json()
    } catch {
      // not json
    }
    throw ApiError.from(res.status, body, res.headers.get('x-request-id') ?? undefined)
  }
  return res.blob()
}
