import AsyncStorage from '@react-native-async-storage/async-storage'
import Constants from 'expo-constants'
import { ApiError, createApi, isApiError, type TokenStore } from '@managie/api-client'
import { normalizeApiUrl } from '@managie/config'

function resolveApiUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL
  if (fromEnv && fromEnv.trim()) return normalizeApiUrl(fromEnv)
  // In dev (Expo), derive the host from the dev server so the app reaches the
  // API on the machine running it (works on simulators, emulators and devices).
  const hostUri = Constants.expoConfig?.hostUri
  if (hostUri) {
    const host = hostUri.split(':')[0]
    if (host) return `http://${host}:8080`
  }
  return normalizeApiUrl(undefined)
}

export const API_URL = resolveApiUrl()

const ACCESS_KEY = 'managie.mobile.access'
const REFRESH_KEY = 'managie.mobile.refresh'

/** Tokens stay in memory for synchronous API headers and are mirrored to AsyncStorage. */
class PersistentTokenStore implements TokenStore {
  accessToken: string | null = null
  refreshToken: string | null = null
  private queue: Promise<void> = Promise.resolve()

  /** Persist tokens in order; callers can await the returned promise to make sure removal completed. */
  setTokens(access: string | null, refresh: string | null): Promise<void> {
    this.accessToken = access
    this.refreshToken = refresh
    const write = this.queue
      .catch(() => undefined)
      .then(async () => {
        try {
          if (access && refresh) {
            await AsyncStorage.multiSet([
              [ACCESS_KEY, access],
              [REFRESH_KEY, refresh],
            ])
          } else {
            await AsyncStorage.multiRemove([ACCESS_KEY, REFRESH_KEY])
          }
        } catch {
          // Storage can be unavailable temporarily; memory tokens remain authoritative for this session.
        }
      })
    this.queue = write
    return write
  }

  async hydrate(): Promise<void> {
    await this.queue.catch(() => undefined)
    try {
      const pairs = await AsyncStorage.multiGet([ACCESS_KEY, REFRESH_KEY])
      const map = new Map(pairs)
      this.accessToken = map.get(ACCESS_KEY) ?? null
      this.refreshToken = map.get(REFRESH_KEY) ?? null
    } catch {
      this.accessToken = null
      this.refreshToken = null
    }
  }
}

export const tokens = new PersistentTokenStore()

/** Mutable bridge between the session provider and the API client. */
export const apiBridge: { businessId: string | null; onExpired: () => void } = {
  businessId: null,
  onExpired: () => {},
}

/**
 * Track whether a token refresh failed because of a network error (as opposed to an
 * invalid refresh token). The shared API client swallows refresh errors and returns
 * the original 401 for both cases; we adapt that here so a transient network failure
 * surfaces as ApiError(status=0) and never wipes the local session.
 */
let refreshNetworkFailures = 0

const trackedFetch: typeof fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
  const isRefresh = url.includes('/v1/auth/refresh')
  try {
    return await globalThis.fetch(input, init)
  } catch (error) {
    if (isRefresh) refreshNetworkFailures += 1
    if (isApiError(error)) throw error
    throw new ApiError(0, 'network_error', 'Réseau indisponible')
  }
}

const rawApi = createApi({
  baseUrl: API_URL,
  tokens,
  getBusinessId: () => apiBridge.businessId,
  onSessionExpired: () => apiBridge.onExpired(),
  fetch: trackedFetch,
})

const HTTP_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS', 'TRACE'])

export const api = new Proxy(rawApi, {
  get(target, prop, receiver) {
    const value: unknown = Reflect.get(target, prop, receiver)
    if (typeof prop !== 'string' || !HTTP_METHODS.has(prop) || typeof value !== 'function') return value
    return (...args: unknown[]) => {
      const failuresBefore = refreshNetworkFailures
      const result = (value as (...a: unknown[]) => Promise<unknown>).apply(target, args)
      if (!result || typeof (result as Promise<unknown>).then !== 'function') return result
      return (result as Promise<{ response?: Response } | undefined>).then((resolved) => {
        if (resolved?.response?.status === 401 && refreshNetworkFailures > failuresBefore) {
          throw new ApiError(0, 'network_error', 'Réseau indisponible')
        }
        return resolved
      })
    }
  },
}) as typeof rawApi
