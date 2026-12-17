import { createApi, type TokenStore } from '@managie/api-client'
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
