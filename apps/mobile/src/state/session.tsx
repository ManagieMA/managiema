import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useQueryClient } from '@tanstack/react-query'
import { isApiError, unwrap, type Schemas } from '@managie/api-client'
import { api, apiBridge, tokens } from '@/lib/api'
import { clearTenantLocalData, requestOutboxFlush } from '@/lib/offline'

export type User = Schemas['User']
export type BusinessAccess = Schemas['BusinessAccess']
export type Business = Schemas['Business']

const BUSINESS_KEY = 'managie.mobile.business'
const SNAPSHOT_KEY = 'managie.mobile.session.snapshot'

interface RegisterValues {
  email: string
  password: string
  name: string
  businessName: string
  businessType: string
}

interface SessionSnapshot {
  user: User
  businesses: BusinessAccess[]
  businessId: string | null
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

function isAuthError(error: unknown): boolean {
  return isApiError(error) && (error.status === 401 || error.status === 403)
}

let snapshotQueue: Promise<void> = Promise.resolve()

function enqueueSnapshotWrite(operation: () => Promise<void>): Promise<void> {
  const next = snapshotQueue.catch(() => undefined).then(operation)
  snapshotQueue = next.catch(() => undefined)
  return next
}

function saveSnapshot(snapshot: SessionSnapshot | null): Promise<void> {
  return enqueueSnapshotWrite(async () => {
    try {
      if (snapshot) await AsyncStorage.setItem(SNAPSHOT_KEY, JSON.stringify(snapshot))
      else await AsyncStorage.removeItem(SNAPSHOT_KEY)
    } catch {
      // Snapshot persistence is best-effort; memory state stays valid.
    }
  })
}

async function loadSnapshot(): Promise<SessionSnapshot | null> {
  try {
    const raw = await AsyncStorage.getItem(SNAPSHOT_KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return null
    const candidate = parsed as Partial<SessionSnapshot>
    if (!candidate.user || !Array.isArray(candidate.businesses)) return null
    return {
      user: candidate.user as User,
      businesses: candidate.businesses as BusinessAccess[],
      businessId: typeof candidate.businessId === 'string' ? candidate.businessId : null,
    }
  } catch {
    return null
  }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [status, setStatus] = useState<SessionApi['status']>('loading')
  const [user, setUser] = useState<User | null>(null)
  const [businesses, setBusinesses] = useState<BusinessAccess[]>([])
  const [businessId, setBusinessId] = useState<string | null>(null)
  const preferredRef = useRef<string | null>(null)
  const userRef = useRef<User | null>(null)
  const businessesRef = useRef<BusinessAccess[]>([])
  const businessIdRef = useRef<string | null>(null)
  const signedInRef = useRef(false)

  const clear = useCallback(async () => {
    const previousBusinessId = apiBridge.businessId ?? businessIdRef.current
    apiBridge.businessId = null
    signedInRef.current = false
    await tokens.setTokens(null, null)
    if (previousBusinessId) {
      try {
        await clearTenantLocalData(previousBusinessId)
      } catch {
        // Local cleanup best-effort; never block logout.
      }
    }
    await saveSnapshot(null)
    userRef.current = null
    businessesRef.current = []
    businessIdRef.current = null
    setUser(null)
    setBusinesses([])
    setBusinessId(null)
    setStatus('signedOut')
    queryClient.clear()
  }, [queryClient])

  useEffect(() => {
    apiBridge.onExpired = () => {
      void clear()
    }
    return () => {
      apiBridge.onExpired = () => {}
    }
  }, [clear])

  const applyAuth = useCallback((data: { user: User; businesses: BusinessAccess[] }) => {
    const chosen = pickBusiness(data.businesses, preferredRef.current)
    const id = chosen?.business.id ?? null
    userRef.current = data.user
    businessesRef.current = data.businesses
    businessIdRef.current = id
    signedInRef.current = true
    setUser(data.user)
    setBusinesses(data.businesses)
    setBusinessId(id)
    apiBridge.businessId = id
    if (id) {
      preferredRef.current = id
      void AsyncStorage.setItem(BUSINESS_KEY, id).catch(() => undefined)
    }
    setStatus('signedIn')
    void saveSnapshot({ user: data.user, businesses: data.businesses, businessId: id })
    if (id) requestOutboxFlush()
  }, [])

  const applySnapshot = useCallback((snapshot: SessionSnapshot) => {
    const chosen = pickBusiness(snapshot.businesses, snapshot.businessId ?? preferredRef.current)
    const id = chosen?.business.id ?? snapshot.businessId ?? null
    if (snapshot.businessId) preferredRef.current = snapshot.businessId
    userRef.current = snapshot.user
    businessesRef.current = snapshot.businesses
    businessIdRef.current = id
    signedInRef.current = true
    setUser(snapshot.user)
    setBusinesses(snapshot.businesses)
    setBusinessId(id)
    apiBridge.businessId = id
    setStatus('signedIn')
  }, [])

  const reload = useCallback(async () => {
    try {
      const data = unwrap(await api.GET('/v1/auth/me'))
      applyAuth(data)
    } catch (err) {
      if (isAuthError(err)) {
        await clear()
        return
      }
      // Network/transient failure: keep the signed-in state from the last-known snapshot.
      if (!signedInRef.current) {
        const snapshot = await loadSnapshot()
        if (snapshot) applySnapshot(snapshot)
        else setStatus('signedOut')
      }
    }
  }, [applyAuth, applySnapshot, clear])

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
        void saveSnapshot(null)
        setStatus('signedOut')
        return
      }
      const snapshot = await loadSnapshot()
      if (!active) return
      if (snapshot) {
        if (snapshot.businessId) preferredRef.current = snapshot.businessId
        applySnapshot(snapshot)
      }
      await reload()
    })()
    return () => {
      active = false
    }
  }, [applySnapshot, reload])

  const login = useCallback(
    async (email: string, password: string) => {
      const data = unwrap(await api.POST('/v1/auth/login', { body: { email, password } }))
      await tokens.setTokens(data.access_token, data.refresh_token)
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
      await tokens.setTokens(data.access_token, data.refresh_token)
      queryClient.clear()
      applyAuth(data)
    },
    [applyAuth, queryClient],
  )

  const demoLogin = useCallback(async () => {
    const data = unwrap(await api.POST('/v1/auth/demo'))
    await tokens.setTokens(data.access_token, data.refresh_token)
    queryClient.clear()
    applyAuth(data)
  }, [applyAuth, queryClient])

  const logout = useCallback(async () => {
    try {
      await api.POST('/v1/auth/logout')
    } catch {
      // session may already be gone
    }
    await clear()
  }, [clear])

  const selectBusiness = useCallback(
    (id: string) => {
      if (businessIdRef.current === id) return
      preferredRef.current = id
      businessIdRef.current = id
      setBusinessId(id)
      apiBridge.businessId = id
      void AsyncStorage.setItem(BUSINESS_KEY, id).catch(() => undefined)
      queryClient.clear()
      if (userRef.current) {
        void saveSnapshot({ user: userRef.current, businesses: businessesRef.current, businessId: id })
      }
      requestOutboxFlush()
    },
    [queryClient],
  )

  const setBusiness = useCallback((next: Business) => {
    const updated = businessesRef.current.map((item) => (item.business.id === next.id ? { ...item, business: next } : item))
    businessesRef.current = updated
    setBusinesses(updated)
    if (userRef.current) {
      void saveSnapshot({ user: userRef.current, businesses: updated, businessId: businessIdRef.current })
    }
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
