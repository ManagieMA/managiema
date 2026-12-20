import { ApiError, createApi, fetchBlob, refreshTokens, type TokenStore } from '@managie/api-client'
import { normalizeApiUrl } from '@managie/config'

export const API_URL = normalizeApiUrl(import.meta.env.PUBLIC_API_URL)

const ACCESS_KEY = 'managie.access'
const REFRESH_KEY = 'managie.refresh'

function readSession(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key)
  } catch {
    return null
  }
}

function writeSession(key: string, value: string | null): void {
  try {
    if (value === null) window.sessionStorage.removeItem(key)
    else window.sessionStorage.setItem(key, value)
  } catch {
    // storage unavailable (private mode)
  }
}

/**
 * Access and refresh tokens are kept in memory + sessionStorage (cleared when the tab closes).
 * Never written to localStorage. See docs/SECURITY_REPORT.md for the residual XSS risk.
 */
class SessionTokenStore implements TokenStore {
  accessToken: string | null = readSession(ACCESS_KEY)
  refreshToken: string | null = readSession(REFRESH_KEY)

  setTokens(access: string | null, refresh: string | null): void {
    this.accessToken = access
    this.refreshToken = refresh
    writeSession(ACCESS_KEY, access)
    writeSession(REFRESH_KEY, refresh)
  }
}

export const tokens = new SessionTokenStore()

/** Mutable bridge between the session provider and the API client (avoids circular imports). */
export const apiBridge: { businessId: string | null; onExpired: () => void } = {
  businessId: null,
  onExpired: () => {},
}

export const api = createApi({
  baseUrl: API_URL,
  tokens,
  getBusinessId: () => apiBridge.businessId,
  onSessionExpired: () => apiBridge.onExpired(),
})

/** Fetch a binary/large response, refreshing an expired access token once. */
export function fetchApiBlob(path: string): Promise<Blob> {
  return fetchBlob(API_URL, tokens, apiBridge.businessId, path, async () => {
    const ok = await refreshTokens(API_URL, tokens)
    if (!ok && !tokens.refreshToken) apiBridge.onExpired()
    return ok
  })
}

async function authorizedJsonRequest(path: string, init: RequestInit): Promise<Response> {
  const run = () => {
    const headers = new Headers(init.headers)
    if (tokens.accessToken) headers.set('Authorization', `Bearer ${tokens.accessToken}`)
    if (apiBridge.businessId) headers.set('X-Business-Id', apiBridge.businessId)
    return fetch(`${API_URL}${path}`, { ...init, headers })
  }
  let response: Response
  try {
    response = await run()
    if (response.status === 401) {
      const ok = await refreshTokens(API_URL, tokens)
      if (ok) response = await run()
      else if (!tokens.refreshToken) apiBridge.onExpired()
    }
  } catch {
    throw new ApiError(0, 'network_error', 'Réseau indisponible')
  }
  return response
}

async function expectJsonOk(response: Response): Promise<Response> {
  if (response.ok) return response
  let body: unknown = null
  try {
    body = await response.json()
  } catch {
    // not JSON
  }
  throw ApiError.from(response.status, body, response.headers.get('x-request-id') ?? undefined)
}

/** Upload the current tenant's business logo (PNG/JPEG base64 payload, server validates). */
export async function uploadBusinessLogo(dataBase64: string): Promise<void> {
  const response = await authorizedJsonRequest('/v1/businesses/current/logo', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data_base64: dataBase64 }),
  })
  await expectJsonOk(response)
}

/** Remove the current tenant's uploaded business logo (no-op when absent). */
export async function removeBusinessLogo(): Promise<void> {
  const response = await authorizedJsonRequest('/v1/businesses/current/logo', { method: 'DELETE' })
  if (response.status === 404) return
  await expectJsonOk(response)
}

export interface AuditVerifyResult {
  valid: boolean
  checked: number
  message?: string | null
}

/** Recompute and verify the tenant's append-only audit hash chain. */
export async function verifyAuditChain(): Promise<AuditVerifyResult> {
  const response = await authorizedJsonRequest('/v1/audit/verify', { method: 'GET' })
  const ok = await expectJsonOk(response)
  return (await ok.json()) as AuditVerifyResult
}
