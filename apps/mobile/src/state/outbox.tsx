import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AppState } from 'react-native'
import { useQueryClient } from '@tanstack/react-query'
import { useToast } from '@/components/ui'
import {
  flushOutbox,
  pendingCount,
  rejectedCommands,
  retryRejected,
  subscribeFlushRequests,
  subscribeOutbox,
  type RejectedCommand,
} from '@/lib/offline'
import { useI18n } from '@/state/i18n'
import { useSession } from '@/state/session'

interface OutboxApi {
  pending: number
  rejected: RejectedCommand[]
  syncing: boolean
  flush: () => Promise<void>
  refresh: () => Promise<void>
  retry: () => Promise<void>
}

const OutboxContext = createContext<OutboxApi | null>(null)

export function OutboxProvider({ children }: { children: ReactNode }) {
  const { status, businessId } = useSession()
  const { t } = useI18n()
  const toast = useToast()
  const queryClient = useQueryClient()
  const [pending, setPending] = useState(0)
  const [rejected, setRejected] = useState<RejectedCommand[]>([])
  const [syncing, setSyncing] = useState(false)

  const businessIdRef = useRef<string | null>(businessId)
  const signedInRef = useRef(status === 'signedIn')
  const pendingRef = useRef(0)
  const syncingRef = useRef(false)
  const rerunRef = useRef(false)
  const flushRef = useRef<() => Promise<void>>(async () => {})
  const refreshRef = useRef<() => Promise<void>>(async () => {})

  const refresh = useCallback(async () => {
    const id = businessIdRef.current
    if (!id || !signedInRef.current) {
      pendingRef.current = 0
      setPending(0)
      setRejected([])
      return
    }
    try {
      const [count, list] = await Promise.all([pendingCount(id), rejectedCommands(id)])
      if (businessIdRef.current !== id) return
      pendingRef.current = count
      setPending(count)
      setRejected(list)
    } catch {
      // Keep previous counters if local storage temporarily fails.
    }
  }, [])

  const flush = useCallback(async () => {
    const id = businessIdRef.current
    if (!id || !signedInRef.current) return
    if (syncingRef.current) {
      rerunRef.current = true
      return
    }
    syncingRef.current = true
    setSyncing(true)
    try {
      const result = await flushOutbox(id)
      if (businessIdRef.current !== id) return
      await refresh()
      if (result.applied > 0 || result.duplicates > 0) {
        toast.success(t('shell.syncedCount', { count: result.applied + result.duplicates }))
        await queryClient.invalidateQueries()
      }
      if (result.rejected.length > 0) {
        toast.error(t('shell.rejectedCount', { count: result.rejected.length }))
      }
    } catch {
      // Commands stay queued; retried on foreground/next interval.
    } finally {
      if (businessIdRef.current === id) {
        syncingRef.current = false
        setSyncing(false)
      } else {
        syncingRef.current = false
        setSyncing(false)
      }
      if (rerunRef.current) {
        rerunRef.current = false
        void flushRef.current()
      }
    }
  }, [queryClient, refresh, t, toast])

  const retry = useCallback(async () => {
    const id = businessIdRef.current
    if (!id || !signedInRef.current) return
    try {
      const restored = await retryRejected(id)
      await refresh()
      if (restored > 0) await flush()
    } catch {
      // Leave rejected commands in place for a later attempt.
    }
  }, [flush, refresh])

  useEffect(() => {
    flushRef.current = flush
  }, [flush])

  useEffect(() => {
    refreshRef.current = refresh
  }, [refresh])

  useEffect(() => {
    businessIdRef.current = businessId
    signedInRef.current = status === 'signedIn'
    if (status !== 'signedIn' || !businessId) {
      pendingRef.current = 0
      setPending(0)
      setRejected([])
      setSyncing(false)
      syncingRef.current = false
      rerunRef.current = false
      return
    }
    void refresh()
    void flush()
  }, [status, businessId, refresh, flush])

  useEffect(() => {
    const unsubscribeChanges = subscribeOutbox(() => {
      void refreshRef.current()
    })
    const unsubscribeFlush = subscribeFlushRequests(() => {
      void flushRef.current()
    })
    return () => {
      unsubscribeChanges()
      unsubscribeFlush()
    }
  }, [])

  useEffect(() => {
    let current = AppState.currentState
    const subscription = AppState.addEventListener('change', (next) => {
      const cameToForeground = current !== 'active' && next === 'active'
      current = next
      if (cameToForeground) {
        void refreshRef.current()
        void flushRef.current()
      }
    })
    return () => {
      subscription.remove()
    }
  }, [])

  useEffect(() => {
    const timer = setInterval(() => {
      if (!signedInRef.current || !businessIdRef.current) return
      if (pendingRef.current <= 0) return
      if (AppState.currentState !== 'active') return
      void flushRef.current()
    }, 15_000)
    return () => clearInterval(timer)
  }, [])

  const value = useMemo<OutboxApi>(
    () => ({ pending, rejected, syncing, flush, refresh, retry }),
    [pending, rejected, syncing, flush, refresh, retry],
  )

  return <OutboxContext.Provider value={value}>{children}</OutboxContext.Provider>
}

export function useOutbox(): OutboxApi {
  const ctx = useContext(OutboxContext)
  if (!ctx) throw new Error('useOutbox must be used inside OutboxProvider')
  return ctx
}
