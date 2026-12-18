import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { isApiError, unwrap, type Schemas } from '@managie/api-client'
import { api, apiBridge, tokens } from './api'

export type User = Schemas['User']
export type BusinessAccess = Schemas['BusinessAccess']
export type Business = Schemas['Business']

const BUSINESS_KEY = 'managie.business'
const SNAPSHOT_KEY = 'managie.session.snapshot'

interface SessionSnapshot {
  user: User
  businesses: BusinessAccess[]
}

function readSnapshot(): SessionSnapshot | null {
  try {
    const raw = window.sessionStorage.getItem(SNAPSHOT_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as SessionSnapshot
    if (!parsed || typeof parsed !== 'object' || !parsed.user || !Array.isArray(parsed.businesses)) return null
    return parsed
  } catch {
    return null
  }
}

function writeSnapshot(snapshot: SessionSnapshot | null): void {
  try {
    if (snapshot) window.sessionStorage.setItem(SNAPSHOT_KEY, JSON.stringify(snapshot))
    else window.sessionStorage.removeItem(SNAPSHOT_KEY)
  } catch {
    // sessionStorage unavailable
  }
}

interface RegisterValues {
  email: string
  password: string
  name: string
  businessName: string
  businessType: string
}

interface SessionApi {
  status: 'loading' | 'signedOut' | 'signedIn'
  user: User | null
  businesses: BusinessAccess[]
  business: Business | null
  role: string
  hasPin: boolean
  login: (email: string, password: string) => Promise<void>
  register: (values: RegisterValues) => Promise<void>
  demoLogin: () => Promise<void>
  logout: () => Promise<void>
  selectBusiness: (id: string) => void
  reload: () => Promise<void>
  setHasPin: (value: boolean) => void
  setBusiness: (business: Business) => void
}

const SessionContext = createContext<SessionApi | null>(null)

function pickBusiness(list: BusinessAccess[], preferredId: string | null): BusinessAccess | null {
  if (list.length === 0) return null
  return list.find((item) => item.business.id === preferredId) ?? list[0] ?? null
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<SessionApi['status']>('loading')
  const [user, setUser] = useState<User | null>(null)
  const [businesses, setBusinesses] = useState<BusinessAccess[]>([])
  const [businessId, setBusinessId] = useState<string | null>(null)
  const statusRef = useRef(status)
  statusRef.current = status
  const queryClient = useQueryClient()

  const clear = useCallback(() => {
    tokens.setTokens(null, null)
    apiBridge.businessId = null
    writeSnapshot(null)
    try {
      for (let i = window.localStorage.length - 1; i >= 0; i -= 1) {
        const key = window.localStorage.key(i)
        if (key && key.startsWith('managie.heldTickets')) window.localStorage.removeItem(key)
      }
    } catch {
      // storage unavailable
    }
    void queryClient.cancelQueries()
    queryClient.clear()
    setUser(null)
    setBusinesses([])
    setBusinessId(null)
    setStatus('signedOut')
  }, [queryClient])

  useEffect(() => {
    apiBridge.onExpired = () => clear()
  }, [clear])

  const applyAuth = useCallback((data: { user: User; businesses: BusinessAccess[] }) => {
    const preferred = (() => {
      try {
        return window.localStorage.getItem(BUSINESS_KEY)
      } catch {
        return null
      }
    })()
    const chosen = pickBusiness(data.businesses, preferred)
    writeSnapshot({ user: data.user, businesses: data.businesses })
    setUser(data.user)
    setBusinesses(data.businesses)
    setBusinessId(chosen?.business.id ?? null)
    apiBridge.businessId = chosen?.business.id ?? null
    if (chosen) {
      try {
        window.localStorage.setItem(BUSINESS_KEY, chosen.business.id)
      } catch {
        // ignore
      }
    }
    setStatus('signedIn')
  }, [])

  const reload = useCallback(async () => {
    try {
      const data = unwrap(await api.GET('/v1/auth/me'))
      applyAuth(data)
    } catch (err) {
      // Only sign out on a definitive auth rejection; keep the cached session through network failures.
      if (isApiError(err) && err.status >= 400 && err.status < 500) {
        clear()
        return
      }
      const snapshot = readSnapshot()
      if (snapshot) {
        applyAuth(snapshot)
      } else {
        setStatus('signedOut')
      }
    }
  }, [applyAuth, clear])

  useEffect(() => {
    if (!tokens.accessToken && !tokens.refreshToken) {
      setStatus('signedOut')
      return
    }
    void reload()
  }, [reload])

  const login = useCallback(
    async (email: string, password: string) => {
      const data = unwrap(await api.POST('/v1/auth/login', { body: { email, password } }))
      tokens.setTokens(data.access_token, data.refresh_token)
      applyAuth(data)
    },
    [applyAuth],
  )

  const register = useCallback(
    async (values: RegisterValues) => {
      const data = unwrap(
        await api.POST('/v1/auth/register', {
          body: {
            email: values.email,
            password: values.password,
            name: values.name,
            business_name: values.businessName,
            business_type: values.businessType,
          },
        }),
      )
      tokens.setTokens(data.access_token, data.refresh_token)
      applyAuth(data)
    },
    [applyAuth],
  )

  const demoLogin = useCallback(async () => {
    const data = unwrap(await api.POST('/v1/auth/demo'))
    tokens.setTokens(data.access_token, data.refresh_token)
    applyAuth(data)
  }, [applyAuth])

  const logout = useCallback(async () => {
    try {
      await api.POST('/v1/auth/logout')
    } catch {
      // session may already be gone
    }
    clear()
  }, [clear])

  const selectBusiness = useCallback(
    (id: string) => {
      if (apiBridge.businessId !== id) {
        // Never show one tenant's cached or in-flight data under another tenant.
        void queryClient.cancelQueries()
        queryClient.clear()
      }
      setBusinessId(id)
      apiBridge.businessId = id
      try {
        window.localStorage.setItem(BUSINESS_KEY, id)
      } catch {
        // ignore
      }
    },
    [queryClient],
  )

  const setHasPin = useCallback((value: boolean) => {
    setBusinesses((current) => current.map((item) => (item.business.id === apiBridge.businessId ? { ...item, has_pin: value } : item)))
  }, [])

  const setBusiness = useCallback((next: Business) => {
    setBusinesses((current) => current.map((item) => (item.business.id === next.id ? { ...item, business: next } : item)))
  }, [])

  const selected = useMemo(() => businesses.find((item) => item.business.id === businessId) ?? null, [businesses, businessId])

  const value = useMemo<SessionApi>(
    () => ({
      status,
      user,
      businesses,
      business: selected?.business ?? null,
      role: selected?.role ?? '',
      hasPin: selected?.has_pin ?? false,
      login,
      register,
      demoLogin,
      logout,
      selectBusiness,
      reload,
      setHasPin,
      setBusiness,
    }),
    [status, user, businesses, selected, login, register, demoLogin, logout, selectBusiness, reload, setHasPin, setBusiness],
  )

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}

export function useSession(): SessionApi {
  const ctx = useContext(SessionContext)
  if (!ctx) throw new Error('useSession must be used inside SessionProvider')
  return ctx
}
