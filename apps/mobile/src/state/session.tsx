import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useQueryClient } from '@tanstack/react-query'
import { unwrap, type Schemas } from '@managie/api-client'
import { api, apiBridge, tokens } from '@/lib/api'

export type User = Schemas['User']
export type BusinessAccess = Schemas['BusinessAccess']
export type Business = Schemas['Business']

const BUSINESS_KEY = 'managie.mobile.business'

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
  businessId: string | null
  role: string
  hasPin: boolean
  login: (email: string, password: string) => Promise<void>
  register: (values: RegisterValues) => Promise<void>
  demoLogin: () => Promise<void>
  logout: () => Promise<void>
  selectBusiness: (id: string) => void
  reload: () => Promise<void>
  setBusiness: (business: Business) => void
}

const SessionContext = createContext<SessionApi | null>(null)

function pickBusiness(list: BusinessAccess[], preferredId: string | null): BusinessAccess | null {
  if (list.length === 0) return null
  return list.find((item) => item.business.id === preferredId) ?? list[0] ?? null
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [status, setStatus] = useState<SessionApi['status']>('loading')
  const [user, setUser] = useState<User | null>(null)
  const [businesses, setBusinesses] = useState<BusinessAccess[]>([])
  const [businessId, setBusinessId] = useState<string | null>(null)
  const preferredRef = useRef<string | null>(null)

  const clear = useCallback(() => {
    tokens.setTokens(null, null)
    apiBridge.businessId = null
    setUser(null)
    setBusinesses([])
    setBusinessId(null)
    setStatus('signedOut')
    queryClient.clear()
  }, [queryClient])

  useEffect(() => {
    apiBridge.onExpired = () => clear()
    return () => {
      apiBridge.onExpired = () => {}
    }
  }, [clear])

  const applyAuth = useCallback(
    (data: { user: User; businesses: BusinessAccess[] }) => {
      const chosen = pickBusiness(data.businesses, preferredRef.current)
      setUser(data.user)
      setBusinesses(data.businesses)
      const id = chosen?.business.id ?? null
      setBusinessId(id)
      apiBridge.businessId = id
      if (id) {
        preferredRef.current = id
        void AsyncStorage.setItem(BUSINESS_KEY, id).catch(() => undefined)
      }
      setStatus('signedIn')
    },
    [],
  )

  const reload = useCallback(async () => {
    try {
      const data = unwrap(await api.GET('/v1/auth/me'))
      applyAuth(data)
    } catch {
      clear()
    }
  }, [applyAuth, clear])

  useEffect(() => {
    let active = true
    void (async () => {
      await tokens.hydrate()
      try {
        preferredRef.current = await AsyncStorage.getItem(BUSINESS_KEY)
      } catch {
        preferredRef.current = null
      }
      if (!active) return
      if (!tokens.accessToken && !tokens.refreshToken) {
        setStatus('signedOut')
        return
      }
      await reload()
    })()
    return () => {
      active = false
    }
  }, [reload])

  const login = useCallback(
    async (email: string, password: string) => {
      const data = unwrap(await api.POST('/v1/auth/login', { body: { email, password } }))
      tokens.setTokens(data.access_token, data.refresh_token)
      queryClient.clear()
      applyAuth(data)
    },
    [applyAuth, queryClient],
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
            business_type: values.businessType || null,
          },
        }),
      )
      tokens.setTokens(data.access_token, data.refresh_token)
      queryClient.clear()
      applyAuth(data)
    },
    [applyAuth, queryClient],
  )

  const demoLogin = useCallback(async () => {
    const data = unwrap(await api.POST('/v1/auth/demo'))
    tokens.setTokens(data.access_token, data.refresh_token)
    queryClient.clear()
    applyAuth(data)
  }, [applyAuth, queryClient])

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
      setBusinessId(id)
      apiBridge.businessId = id
      preferredRef.current = id
      void AsyncStorage.setItem(BUSINESS_KEY, id).catch(() => undefined)
      queryClient.clear()
    },
    [queryClient],
  )

  const setBusiness = useCallback((next: Business) => {
    setBusinesses((current) => current.map((item) => (item.business.id === next.id ? { ...item, business: next } : item)))
  }, [])

  const value = useMemo<SessionApi>(() => {
    const selected = businesses.find((item) => item.business.id === businessId) ?? null
    return {
      status,
      user,
      businesses,
      business: selected?.business ?? null,
      businessId,
      role: selected?.role ?? '',
      hasPin: selected?.has_pin ?? false,
      login,
      register,
      demoLogin,
      logout,
      selectBusiness,
      reload,
      setBusiness,
    }
  }, [status, user, businesses, businessId, login, register, demoLogin, logout, selectBusiness, reload, setBusiness])

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}

export function useSession(): SessionApi {
  const ctx = useContext(SessionContext)
  if (!ctx) throw new Error('useSession must be used inside SessionProvider')
  return ctx
}
