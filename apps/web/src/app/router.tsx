import { Navigate, Outlet, createHashHistory, createRootRoute, createRoute, createRouter, useRouterState } from '@tanstack/react-router'
import { isTauri } from '@/lib/desktop'
import { demoSearch } from '@/lib/demo'
import { useSession } from '@/lib/session'
import { useI18n } from '@/lib/i18n'
import { Shell } from './Shell'
import { LoginPage, RegisterPage } from '@/pages/Auth'
import { OnboardingPage } from '@/pages/Onboarding'
import { HomePage } from '@/pages/Home'
import { PosPage } from '@/pages/Pos'
import { ProductsPage } from '@/pages/Products'
import { CategoriesPage, SuppliersPage } from '@/pages/Catalog'
import { CustomersPage } from '@/pages/Customers'
import { StockPage } from '@/pages/Stock'
import { MovementsPage } from '@/pages/Movements'
import { AlertsPage } from '@/pages/Alerts'
import { SalesPage } from '@/pages/Sales'
import { DocumentsPage } from '@/pages/Documents'
import { ReportsPage } from '@/pages/Reports'
import { SettingsPage } from '@/pages/Settings'
import { AuditPage } from '@/pages/Audit'
import { BillingPage } from '@/pages/Billing'
import { AdminBillingPage } from '@/pages/AdminBilling'
import { SyncPage } from '@/pages/Sync'

function Splash() {
  const { t } = useI18n()
  return (
    <div className="loading-block" style={{ minHeight: '100dvh' }}>
      <img className="brand-logo brand-logo-splash" src="/brand/managie-icon-color.svg" alt="" width="64" height="64" aria-hidden="true" />
      <span>{t('common.loading')}</span>
    </div>
  )
}

function Root() {
  return <Outlet />
}

function AuthLayout() {
  const { status, business } = useSession()
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  if (status === 'loading') return <Splash />
  if (status === 'signedIn' && (pathname === '/login' || pathname === '/register')) return <Navigate to={business ? '/home' : '/onboarding'} replace />
  return <Outlet />
}

function AppLayout() {
  const { status, business } = useSession()
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const searchStr = useRouterState({ select: (state) => state.location.searchStr })
  if (status === 'loading') return <Splash />
  if (status === 'signedOut') return <Navigate to="/login" search={demoSearch(searchStr) ?? {}} replace />
  if (pathname === '/onboarding') return <Outlet />
  if (!business) return <Navigate to="/onboarding" replace />
  // Remount the shell (and every page) on business switch so no local state leaks across tenants.
  return (
    <Shell key={business.id}>
      <Outlet />
    </Shell>
  )
}

function IndexRedirect() {
  const { status, business } = useSession()
  const searchStr = useRouterState({ select: (state) => state.location.searchStr })
  if (status === 'loading') return <Splash />
  if (status === 'signedOut') return <Navigate to="/login" search={demoSearch(searchStr) ?? {}} replace />
  if (!business) return <Navigate to="/onboarding" replace />
  return <Navigate to="/home" replace />
}

function AppRedirect() {
  return <Navigate to="/home" search={{ demo: '1' }} replace />
}

function NotFound() {
  const { t } = useI18n()
  return (
    <div className="page">
      <div className="card">
        <div className="empty-state">
          <div className="empty-arch empty-icon" aria-hidden="true">
            404
          </div>
          <h2 className="empty-title">{t('common.errorTitle')}</h2>
          <p className="empty-desc">{t('common.errorMessage')}</p>
          <a href="/home" className="btn btn-primary btn-md">
            {t('nav.overview')}
          </a>
        </div>
      </div>
    </div>
  )
}

const rootRoute = createRootRoute({ component: Root, notFoundComponent: NotFound })
const indexRoute = createRoute({ getParentRoute: () => rootRoute, path: '/', component: IndexRedirect })
const authLayout = createRoute({ getParentRoute: () => rootRoute, id: 'auth', component: AuthLayout })

const appRedirectRoute = createRoute({ getParentRoute: () => rootRoute, path: '/app', component: AppRedirect })
const loginRoute = createRoute({ getParentRoute: () => authLayout, path: '/login', component: LoginPage })
const registerRoute = createRoute({ getParentRoute: () => authLayout, path: '/register', component: RegisterPage })

// Unique layout id: `path: '/app'` already owns the '/app' route id above.
const appLayout = createRoute({ getParentRoute: () => rootRoute, id: 'app-layout', component: AppLayout })

const page = <const TPath extends string>(path: TPath, component: () => React.ReactElement) =>
  createRoute({ getParentRoute: () => appLayout, path, component })

const onboardingRoute = page('/onboarding', OnboardingPage)
const homeRoute = page('/home', HomePage)
const posRoute = page('/pos', PosPage)
const productsRoute = page('/products', ProductsPage)
const categoriesRoute = page('/categories', CategoriesPage)
const suppliersRoute = page('/suppliers', SuppliersPage)
const customersRoute = page('/customers', CustomersPage)
const stockRoute = page('/stock', StockPage)
const movementsRoute = page('/movements', MovementsPage)
const alertsRoute = page('/alerts', AlertsPage)
const salesRoute = page('/sales', SalesPage)
const documentsRoute = page('/documents', DocumentsPage)
const reportsRoute = page('/reports', ReportsPage)
const settingsRoute = page('/settings', SettingsPage)
const auditRoute = page('/audit', AuditPage)
const billingRoute = page('/billing', BillingPage)
const adminBillingRoute = page('/admin/billing', AdminBillingPage)
const syncRoute = page('/sync', SyncPage)

const routeTree = rootRoute.addChildren([
  indexRoute,
  appRedirectRoute,
  authLayout.addChildren([loginRoute, registerRoute]),
  appLayout.addChildren([
    onboardingRoute,
    homeRoute,
    posRoute,
    productsRoute,
    categoriesRoute,
    suppliersRoute,
    customersRoute,
    stockRoute,
    movementsRoute,
    alertsRoute,
    salesRoute,
    documentsRoute,
    reportsRoute,
    settingsRoute,
    auditRoute,
    billingRoute,
    adminBillingRoute,
    syncRoute,
  ]),
])

export const router = createRouter({
  routeTree,
  defaultPreload: 'intent',
  scrollRestoration: true,
  ...(isTauri() ? { history: createHashHistory() } : {}),
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
