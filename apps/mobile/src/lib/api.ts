import AsyncStorage from '@react-native-async-storage/async-storage'
import Constants from 'expo-constants'
import { createApi, type TokenStore } from '@managie/api-client'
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

  setTokens(access: string | null, refresh: string | null): void {
    this.accessToken = access
    this.refreshToken = refresh
    if (access && refresh) {
      void AsyncStorage.multiSet([
        [ACCESS_KEY, access],
        [REFRESH_KEY, refresh],
      ]).catch(() => undefined)
    } else {
      void AsyncStorage.multiRemove([ACCESS_KEY, REFRESH_KEY]).catch(() => undefined)
    }
  }

  async hydrate(): Promise<void> {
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

export const api = createApi({
  baseUrl: API_URL,
  tokens,
  getBusinessId: () => apiBridge.businessId,
  onSessionExpired: () => apiBridge.onExpired(),
})
