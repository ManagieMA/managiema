import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate, useRouterState } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  ChevronDown,
  CreditCard,
  FileText,
  Languages,
  LayoutDashboard,
  LogOut,
  Menu,
  Monitor,
  Moon,
  Package,
  Receipt,
  RefreshCw,
  ScrollText,
  Search,
  Settings,
  ShoppingCart,
  Sun,
  Tags,
  Truck,
  Users,
  Warehouse,
  WifiOff,
  X,
} from 'lucide-react'
import { unwrap } from '@managie/api-client'
import { useToast } from '@managie/ui-web'
import { API_URL, api, tokens } from '@/lib/api'
import { useI18n } from '@/lib/i18n'
import { useSession } from '@/lib/session'
import { useTheme } from '@/lib/theme'
import {
  flushOutbox,
  pendingCount,
  rejectedCommands,
  retryRejected as retryRejectedCommands,
  subscribeOutbox,
  subscribeSyncRequests,
} from '@/lib/offline'
import { createSyncScheduler } from '@/lib/sync-scheduler'
import { CommandPalette } from './CommandPalette'
import type { Locale } from '@managie/i18n'

interface NavItem {
  to: string
  labelKey: string
  icon: typeof Search
}

const NAV_GROUPS: { titleKey: string; items: NavItem[] }[] = [
  {
    titleKey: 'shell.groupGeneral',
    items: [
      { to: '/home', labelKey: 'nav.overview', icon: LayoutDashboard },
      { to: '/pos', labelKey: 'nav.pos', icon: ShoppingCart },
    ],
  },
  {
    titleKey: 'shell.groupCatalog',
    items: [
      { to: '/products', labelKey: 'nav.products', icon: Package },
      { to: '/categories', labelKey: 'nav.categories', icon: Tags },
      { to: '/suppliers', labelKey: 'nav.suppliers', icon: Truck },
      { to: '/customers', labelKey: 'nav.customers', icon: Users },
    ],
  },
  {
    titleKey: 'shell.groupStock',
    items: [
      { to: '/stock', labelKey: 'nav.inventory', icon: Warehouse },
      { to: '/movements', labelKey: 'nav.movements', icon: ArrowLeftRight },
      { to: '/alerts', labelKey: 'nav.alerts', icon: Bell },
    ],
  },
  {
    titleKey: 'shell.groupSales',
    items: [
      { to: '/sales', labelKey: 'nav.sales', icon: Receipt },
      { to: '/documents', labelKey: 'nav.invoices', icon: FileText },
      { to: '/reports', labelKey: 'nav.reports', icon: BarChart3 },
    ],
  },
  {
    titleKey: 'shell.groupSystem',
    items: [
      { to: '/settings', labelKey: 'nav.settings', icon: Settings },
      { to: '/billing', labelKey: 'nav.billing', icon: CreditCard },
      { to: '/sync', labelKey: 'nav.sync', icon: RefreshCw },
      { to: '/audit', labelKey: 'nav.audit', icon: ScrollText },
    ],
  },
]

const DEMO_BANNER_KEY = 'managie.demoBannerDismissed'

export function Shell({ children }: { children: ReactNode }) {
  const { t, locale, setLocale } = useI18n()
  const { user, business, role, logout } = useSession()
  const { mode, resolved, setMode } = useTheme()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const [menuOpen, setMenuOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine)
  const [pending, setPending] = useState(0)
  const [rejected, setRejected] = useState(0)
  const [bannerDismissed, setBannerDismissed] = useState(() => {
    try {
      return window.sessionStorage.getItem(DEMO_BANNER_KEY) === '1'
    } catch {
      return false
    }
  })
  const [userMenu, setUserMenu] = useState(false)
  const [notifOpen, setNotifOpen] = useState(false)
  const syncRef = useRef<() => Promise<boolean>>(async () => true)
  const refreshRef = useRef<() => Promise<void>>(async () => {})
  const schedulerRef = useRef<ReturnType<typeof createSyncScheduler> | null>(null)

  const notificationsQuery = useQuery({
    queryKey: ['notifications', business?.id],
    enabled: Boolean(business),
    queryFn: async () => unwrap(await api.GET('/v1/notifications')),
    refetchInterval: 60_000,
  })
  const notifications = notificationsQuery.data ?? []
  const unreadCount = notifications.filter((n) => !n.read_at).length

  // Realtime owner updates (SSE with the bearer token): online payments and customer declarations.
  useEffect(() => {
    if (!business) return
    const ctrl = new AbortController()
    let retryTimer: number | undefined
    const connect = async () => {
      try {
        const res = await fetch(`${API_URL}/v1/events`, {
          headers: {
            accept: 'text/event-stream',
            authorization: `Bearer ${tokens.accessToken ?? ''}`,
            'x-business-id': business.id,
          },
          signal: ctrl.signal,
        })
        if (!res.ok || !res.body) throw new Error('events unavailable')
        const reader = res.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ''
        for (;;) {
          const { value, done } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          let cut = buffer.indexOf('\n\n')
          while (cut >= 0) {
            const chunk = buffer.slice(0, cut)
            buffer = buffer.slice(cut + 2)
            for (const line of chunk.split('\n')) {
              if (!line.startsWith('data:')) continue
              try {
                const event = JSON.parse(line.slice(5).trim()) as { kind?: string }
                if (event.kind === 'payment.received' || event.kind === 'payment.declared' || event.kind === 'payment.refund_due' || event.kind === 'payment.confirmed') {
                  const key = event.kind === 'payment.declared' ? 'shell.paymentDeclared' : event.kind === 'payment.received' ? 'shell.paymentReceived' : 'shell.notificationsTitle'
                  toast.info(t(key))
                  void queryClient.invalidateQueries({ queryKey: ['notifications'] })
                  void queryClient.invalidateQueries({ queryKey: ['sales'] })
                  void queryClient.invalidateQueries({ queryKey: ['cash'] })
                  void queryClient.invalidateQueries({ queryKey: ['customers'] })
                }
              } catch {
                // ignore non-JSON keepalive frames
              }
            }
            cut = buffer.indexOf('\n\n')
          }
        }
      } catch {
        if (ctrl.signal.aborted) return
      }
      if (!ctrl.signal.aborted) retryTimer = window.setTimeout(() => void connect(), 5000)
    }
    void connect()
    return () => {
      ctrl.abort()
      if (retryTimer) window.clearTimeout(retryTimer)
    }
  }, [business, queryClient, t, toast])

  const markAllRead = async () => {
    try {
      await api.POST('/v1/notifications/read-all')
      await notificationsQuery.refetch()
    } catch {
      toast.error(t('common.error'))
    }
  }

  const refreshPending = useCallback(async () => {
    try {
      const [count, rejectedList] = await Promise.all([pendingCount(), rejectedCommands()])
      setPending(count)
      setRejected(rejectedList.length)
    } catch {
      // Keep the last known counters if local storage temporarily fails.
    }
  }, [])

  const syncNow = useCallback(async (): Promise<boolean> => {
    if (!navigator.onLine) return true
    try {
      const result = await flushOutbox()
      await refreshPending()
      if (result.applied > 0 || result.duplicates > 0) {
        toast.success(t('shell.syncedCount', { count: result.applied + result.duplicates }))
        await queryClient.invalidateQueries()
      }
      if (result.rejected.length > 0) {
        toast.error(t('shell.rejectedCount', { count: result.rejected.length }))
      }
      return result.retry.length === 0
    } catch {
      await refreshPending()
      return false
    }
  }, [queryClient, refreshPending, t, toast])

  useEffect(() => {
    syncRef.current = syncNow
  }, [syncNow])

  useEffect(() => {
    refreshRef.current = refreshPending
  }, [refreshPending])

  useEffect(() => {
    const scheduler = createSyncScheduler({
      run: () => syncRef.current(),
      isOnline: () => navigator.onLine,
    })
    schedulerRef.current = scheduler
    void refreshRef.current()
    scheduler.start()
    const unsubscribeChanges = subscribeOutbox(() => void refreshRef.current())
    const unsubscribeSync = subscribeSyncRequests(() => scheduler.trigger())
    const goOnline = () => {
      setOnline(true)
      scheduler.trigger()
    }
    const goOffline = () => setOnline(false)
    window.addEventListener('online', goOnline)
    window.addEventListener('offline', goOffline)
    const interval = window.setInterval(() => void refreshRef.current(), 5000)
    return () => {
      scheduler.stop()
      schedulerRef.current = null
      unsubscribeChanges()
      unsubscribeSync()
      window.removeEventListener('online', goOnline)
      window.removeEventListener('offline', goOffline)
      window.clearInterval(interval)
    }
  }, [])

  const retryRejectedNow = async () => {
    try {
      const restored = await retryRejectedCommands()
      await refreshPending()
      if (restored > 0) toast.success(t('sync.retryQueued', { count: restored }))
    } catch {
      toast.error(t('common.error'))
    }
  }

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setPaletteOpen((open) => !open)
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  useEffect(() => {
    setMenuOpen(false)
    setUserMenu(false)
  }, [pathname])

  const cycleTheme = () => {
    setMode(mode === 'light' ? 'dark' : mode === 'dark' ? 'system' : 'light')
  }
  const ThemeIcon = mode === 'light' ? Sun : mode === 'dark' ? Moon : Monitor
  const nextLocale: Locale = locale === 'fr' ? 'ar' : locale === 'ar' ? 'en' : 'fr'
  const showDemoBanner = Boolean(business?.is_demo) && !bannerDismissed

  return (
    <div className="app-shell">
      <aside className={`sidebar${menuOpen ? ' open' : ''}`} aria-label={t('shell.menu')}>
        <Link to="/home" className="brand-lockup">
          <img
            className="brand-logo"
            src={resolved === 'dark' ? '/brand/managie-horizontal-color-dark.svg' : '/brand/managie-horizontal-color-light.svg'}
            alt="managie.ma"
            width="164"
            height="28"
          />
        </Link>
        <nav className="stack" aria-label={t('shell.menu')}>
          {NAV_GROUPS.map((group) => (
            <div className="nav-group" key={group.titleKey}>
              <p className="nav-group-title">{t(group.titleKey)}</p>
              {group.items.map((item) => {
                const Icon = item.icon
                return (
                  <Link key={item.to} to={item.to} className="nav-item" activeProps={{ 'aria-current': 'page' }}>
                    <Icon className="icon" aria-hidden="true" />
                    <span>{t(item.labelKey)}</span>
                  </Link>
                )
              })}
            </div>
          ))}
        </nav>
        <div className="sidebar-foot">
          {business ? (
            <div className="business-chip">
              <span className="small muted">{t('shell.business')}</span>
              <strong className="truncate">{business.name}</strong>
              <span className="small muted">{role}</span>
            </div>
          ) : null}
          <Link to="/settings" className="nav-item">
            <Settings className="icon" aria-hidden="true" />
            <span>{t('nav.settings')}</span>
          </Link>
        </div>
      </aside>
      <div className={`sidebar-backdrop${menuOpen ? ' open' : ''}`} onClick={() => setMenuOpen(false)} aria-hidden="true" />
      <div className="main-area">
        <header className="topbar">
          <button type="button" className="icon-btn menu-btn" aria-label={t('shell.menu')} onClick={() => setMenuOpen(true)}>
            <Menu className="icon" aria-hidden="true" />
          </button>
          <button type="button" className="topbar-search" onClick={() => setPaletteOpen(true)}>
            <Search className="icon" aria-hidden="true" />
            <span className="truncate">{t('shell.searchPlaceholder')}</span>
            <kbd>Ctrl K</kbd>
          </button>
          <div className="topbar-actions">
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                className="icon-btn"
                aria-label={t('shell.notificationsTitle')}
                title={t('shell.notificationsTitle')}
                aria-haspopup="menu"
                aria-expanded={notifOpen}
                onClick={() => setNotifOpen((open) => !open)}
              >
                <Bell className="icon" aria-hidden="true" />
                {unreadCount > 0 ? (
                  <span
                    aria-label={`${unreadCount}`}
                    style={{
                      position: 'absolute',
                      top: 2,
                      insetInlineEnd: 2,
                      minWidth: 16,
                      height: 16,
                      borderRadius: 999,
                      background: 'var(--m-primary)',
                      color: 'var(--m-on-primary)',
                      fontSize: 10,
                      fontWeight: 700,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: '0 4px',
                    }}
                  >
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                ) : null}
              </button>
              {notifOpen ? (
                <div
                  role="menu"
                  className="card"
                  style={{ position: 'absolute', insetInlineEnd: 0, top: 'calc(100% + 8px)', width: 'min(340px, calc(100vw - 24px))', padding: 12, zIndex: 60, display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 420, overflowY: 'auto' }}
                >
                  <div className="row-between" style={{ gap: 8 }}>
                    <strong>{t('shell.notificationsTitle')}</strong>
                    {unreadCount > 0 ? (
                      <button type="button" className="link-btn small" onClick={() => void markAllRead()}>
                        {t('shell.markAllRead')}
                      </button>
                    ) : null}
                  </div>
                  <hr className="divider" />
                  {notifications.length === 0 ? (
                    <p className="small muted">{t('shell.notificationsEmpty')}</p>
                  ) : (
                    notifications.slice(0, 12).map((n) => (
                      <div key={n.id} style={{ padding: '6px 8px', borderRadius: 10, background: n.read_at ? 'transparent' : 'var(--m-surface-alt)' }}>
                        <strong className="small" style={{ display: 'block' }}>{n.title}</strong>
                        <span className="small muted" style={{ display: 'block' }}>{n.body}</span>
                      </div>
                    ))
                  )}
                </div>
              ) : null}
            </div>
            <button type="button" className="icon-btn" aria-label={t('shell.language')} title={t('shell.language')} onClick={() => setLocale(nextLocale)}>
              <Languages className="icon" aria-hidden="true" />
              <span className="sr-only">{locale}</span>
            </button>
            <span className="small muted" aria-hidden="true" style={{ textTransform: 'uppercase', fontWeight: 700 }}>
              {locale}
            </span>
            <button type="button" className="icon-btn" aria-label={t('shell.theme')} title={`${t('shell.theme')}: ${mode}`} onClick={cycleTheme}>
              <ThemeIcon className="icon" aria-hidden="true" />
            </button>
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                aria-haspopup="menu"
                aria-expanded={userMenu}
                aria-label={user?.name ?? t('shell.account')}
                title={user?.name ?? t('shell.account')}
                onClick={() => setUserMenu((open) => !open)}
              >
                <span className="truncate" style={{ maxWidth: 120 }}>
                  {user?.name ?? ''}
                </span>
                <ChevronDown className="icon" aria-hidden="true" />
              </button>
              {userMenu ? (
                <div
                  role="menu"
                  className="card"
                  style={{ position: 'absolute', insetInlineEnd: 0, top: 'calc(100% + 8px)', minWidth: 220, padding: 12, zIndex: 50, display: 'flex', flexDirection: 'column', gap: 8 }}
                >
                  <div>
                    <strong className="truncate" style={{ display: 'block' }}>
                      {user?.name}
                    </strong>
                    <span className="small muted truncate" style={{ display: 'block' }}>
                      {user?.email}
                    </span>
                  </div>
                  {role === 'owner' && business?.legal_form !== undefined ? (
                    <label className="field">
                      <span className="field-label">{t('shell.business')}</span>
                      <span className="small">{business?.name}</span>
                    </label>
                  ) : null}
                  <hr className="divider" />
                  <button
                    type="button"
                    role="menuitem"
                    className="btn btn-ghost btn-sm"
                    style={{ justifyContent: 'flex-start' }}
                    onClick={() => {
                      setUserMenu(false)
                      void logout().then(() => navigate({ to: '/login' }))
                    }}
                  >
                    <LogOut className="icon" aria-hidden="true" />
                    {t('shell.signOut')}
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </header>
        {showDemoBanner ? (
          <div className="demo-banner" role="status">
            <span className="grow">{t('shell.demoBanner')}</span>
            <button
              type="button"
              className="icon-btn"
              style={{ width: 28, height: 28 }}
              aria-label={t('common.close')}
              onClick={() => {
                setBannerDismissed(true)
                try {
                  window.sessionStorage.setItem(DEMO_BANNER_KEY, '1')
                } catch {
                  // ignore
                }
              }}
            >
              <X className="icon" aria-hidden="true" />
            </button>
          </div>
        ) : null}
        {!online || pending > 0 || rejected > 0 ? (
          <div className="offline-banner" role="status">
            <WifiOff className="icon" aria-hidden="true" />
            <span>
              {!online ? t('shell.offline') : ''} {pending > 0 ? t('shell.pendingCommands', { count: pending }) : ''}{' '}
              {rejected > 0 ? t('shell.rejectedCount', { count: rejected }) : ''}
            </span>
            {online && pending > 0 ? (
              <button type="button" className="link-btn" onClick={() => schedulerRef.current?.trigger()}>
                {t('common.retry')}
              </button>
            ) : null}
            {rejected > 0 ? (
              <>
                <button type="button" className="link-btn" onClick={() => navigate({ to: '/sync' })}>
                  {t('sync.review')}
                </button>
                <button type="button" className="link-btn" disabled={!online} onClick={() => void retryRejectedNow()}>
                  {t('sync.retryAll')}
                </button>
              </>
            ) : null}
          </div>
        ) : null}
        <main className="grow" id="main">
          {children}
        </main>
      </div>
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  )
}
