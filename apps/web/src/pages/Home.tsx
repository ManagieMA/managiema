import { Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import {
  AlertTriangle,
  ArrowRight,
  CreditCard,
  Package,
  Receipt,
  ShoppingCart,
  TrendingUp,
  Wallet,
  Warehouse,
} from 'lucide-react'
import { unwrap } from '@managie/api-client'
import { Badge, Card, EmptyState, InlineAlert, PageHeader, SectionHeader, Skeleton } from '@managie/ui-web'
import { api } from '@/lib/api'
import { docStatusTone, errorMessage, methodLabel, paymentStatusTone, startOfDayIso, startOfTodayIso } from '@/lib/format'
import { useI18n } from '@/lib/i18n'
import { useSession } from '@/lib/session'

export function HomePage() {
  const { t, money, qty, dateTime } = useI18n()
  const { business } = useSession()
  const from = startOfTodayIso()

  const summaryQuery = useQuery({
    queryKey: ['reports', 'summary', from],
    queryFn: async () => unwrap(await api.GET('/v1/reports/summary', { params: { query: { from } } })),
  })
  const ageingQuery = useQuery({
    queryKey: ['reports', 'ageing'],
    queryFn: async () => unwrap(await api.GET('/v1/reports/ageing')),
  })
  const valuationQuery = useQuery({
    queryKey: ['reports', 'valuation'],
    queryFn: async () => unwrap(await api.GET('/v1/reports/valuation')),
  })
  const alertsQuery = useQuery({
    queryKey: ['stock', 'alerts'],
    queryFn: async () => unwrap(await api.GET('/v1/stock/alerts')),
  })
  const salesQuery = useQuery({
    queryKey: ['sales', 'recent'],
    queryFn: async () => unwrap(await api.GET('/v1/sales', { params: { query: { limit: 5 } } })),
  })
  const sessionQuery = useQuery({
    queryKey: ['cash', 'session'],
    queryFn: async () => unwrap(await api.GET('/v1/cash/session')),
  })
  const openSession = sessionQuery.data
  const zReportQuery = useQuery({
    queryKey: ['cash', 'zreport', openSession?.id],
    enabled: Boolean(openSession?.id),
    queryFn: async () => unwrap(await api.GET('/v1/cash/sessions/{id}/zreport', { params: { path: { id: openSession!.id } } })),
  })
  const yesterdayFrom = startOfDayIso(1)
  const yesterdayQuery = useQuery({
    queryKey: ['reports', 'summary', yesterdayFrom, from],
    queryFn: async () => unwrap(await api.GET('/v1/reports/summary', { params: { query: { from: yesterdayFrom, to: from } } })),
  })

  const summary = summaryQuery.data
  const ageing = ageingQuery.data
  const valuation = valuationQuery.data
  const alerts = alertsQuery.data
  const sales = salesQuery.data ?? []
  const error = summaryQuery.error ?? ageingQuery.error ?? valuationQuery.error ?? alertsQuery.error
  const todayTotal = summary?.total_gross ?? 0
  const yesterdayTotal = yesterdayQuery.data?.total_gross ?? 0
  const delta = yesterdayTotal > 0 ? Math.round(((todayTotal - yesterdayTotal) / yesterdayTotal) * 100) : null
  const deltaLabel = delta === null ? null : `${delta > 0 ? '+' : ''}${delta} % ${t('home.vsYesterday')}`
  const drawerCash = openSession ? (zReportQuery.data?.expected_cash ?? 0) : 0

  return (
    <div className="page">
      <PageHeader
        title={t('home.title')}
        description={business ? `${business.name} · ${t('home.overline')}` : t('home.overline')}
        actions={
          <>
            <Link to="/pos" className="btn btn-primary btn-md">
              <ShoppingCart className="icon" aria-hidden="true" />
              <span>{t('home.newSale')}</span>
            </Link>
            <Link to="/products" className="btn btn-secondary btn-md">
              <Package className="icon" aria-hidden="true" />
              <span>{t('home.newProduct')}</span>
            </Link>
          </>
        }
      />

      {error ? <InlineAlert tone="danger">{errorMessage(t, error)}</InlineAlert> : null}

      <section className="kpi-grid" aria-label={t('home.title')}>
        <div className="kpi">
          <div className="kpi-top">
            <span className="kpi-label">{t('home.todaySales')}</span>
            <span className="kpi-icon">
              <TrendingUp className="icon" aria-hidden="true" />
            </span>
          </div>
          {summaryQuery.isLoading ? (
            <Skeleton className="h-8" />
          ) : (
            <span className="kpi-value">{money(summary?.total_gross ?? 0)}</span>
          )}
          <span className="kpi-sub">
            {summary?.sales_count ?? 0} {t('home.salesCount')}
            {deltaLabel ? <span className="small" style={{ marginInlineStart: 8 }}>{deltaLabel}</span> : null}
          </span>
        </div>
        <div className="kpi">
          <div className="kpi-top">
            <span className="kpi-label">{t('home.cashPosition')}</span>
            <span className="kpi-icon">
              <Wallet className="icon" aria-hidden="true" />
            </span>
          </div>
          {sessionQuery.isLoading || (openSession && zReportQuery.isLoading) ? (
            <Skeleton className="h-8" />
          ) : (
            <span className="kpi-value">{money(drawerCash)}</span>
          )}
          <span className="kpi-sub">
            {openSession ? (
              <Link to="/pos" className="small">
                {t('pos.registerOpen')}
              </Link>
            ) : (
              t('pos.registerClosed')
            )}
          </span>
        </div>
        <div className="kpi">
          <div className="kpi-top">
            <span className="kpi-label">{t('home.creditOwed')}</span>
            <span className="kpi-icon">
              <CreditCard className="icon" aria-hidden="true" />
            </span>
          </div>
          {ageingQuery.isLoading ? <Skeleton className="h-8" /> : <span className="kpi-value">{money(ageing?.total ?? 0)}</span>}
          <span className="kpi-sub">{t('reports.ageing')}</span>
        </div>
        <div className="kpi">
          <div className="kpi-top">
            <span className="kpi-label">{t('home.stockValue')}</span>
            <span className="kpi-icon">
              <Warehouse className="icon" aria-hidden="true" />
            </span>
          </div>
          {valuationQuery.isLoading ? <Skeleton className="h-8" /> : <span className="kpi-value">{money(valuation?.total_value ?? 0)}</span>}
          <span className="kpi-sub">{valuation?.product_count ?? 0} {t('home.productsInStock')}</span>
        </div>
        <div className="kpi">
          <div className="kpi-top">
            <span className="kpi-label">{t('home.lowStockAlerts')}</span>
            <span className="kpi-icon">
              <AlertTriangle className="icon" aria-hidden="true" />
            </span>
          </div>
          {alertsQuery.isLoading ? <Skeleton className="h-8" /> : <span className="kpi-value">{alerts?.length ?? 0}</span>}
          <span className="kpi-sub">
            <Link to="/alerts" className="small">
              {t('home.viewAllAlerts', { count: alerts?.length ?? 0 })}
            </Link>
          </span>
        </div>
      </section>

      <div className="grid-main">
        <Card>
          <SectionHeader
            title={t('home.recentSales')}
            actions={
              <Link to="/sales" className="btn btn-secondary btn-sm">
                {t('common.viewAll')}
              </Link>
            }
          />
          <div className="table-wrap" style={{ marginTop: 12 }}>
            {salesQuery.isLoading ? (
              <div className="stack">
                <Skeleton />
                <Skeleton />
                <Skeleton />
              </div>
            ) : sales.length === 0 ? (
              <EmptyState arch icon={<Receipt className="icon" aria-hidden="true" />} title={t('sales.empty')} description={t('sales.emptyHint')} />
            ) : (
              <table className="table">
                <thead>
                  <tr>
                    <th>{t('table.ref')}</th>
                    <th>{t('table.date')}</th>
                    <th>{t('table.method')}</th>
                    <th className="right">{t('table.total')}</th>
                  </tr>
                </thead>
                <tbody>
                  {sales.map((detail) => (
                    <tr key={detail.sale.id}>
                      <td>
                        <strong className="mono">{detail.sale.ref_}</strong>
                      </td>
                      <td>{dateTime(detail.sale.at)}</td>
                      <td>
                        <Badge tone="neutral">{methodLabel(t, detail.sale.payment_method)}</Badge>
                      </td>
                      <td className="numeric">{money(detail.sale.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </Card>

        <div className="stack-lg">
          <Card>
            <SectionHeader title={t('home.bestSellers')} />
            <div className="bar-list" style={{ marginTop: 14 }}>
              {(summary?.top_products ?? []).length === 0 ? (
                <p className="muted small">{t('reports.noData')}</p>
              ) : (
                (summary?.top_products ?? []).slice(0, 5).map((item) => {
                  const max = Math.max(...(summary?.top_products ?? []).map((p) => p.revenue_gross), 1)
                  return (
                    <div className="bar-row" key={item.name}>
                      <span className="truncate">{item.name}</span>
                      <span className="mono">{money(item.revenue_gross)}</span>
                      <span className="bar-track">
                        <span className="bar-fill" style={{ width: `${Math.max(4, Math.round((item.revenue_gross / max) * 100))}%` }} />
                      </span>
                    </div>
                  )
                })
              )}
            </div>
          </Card>
          <Card>
            <SectionHeader title={t('home.toRestock')} />
            <div className="stack" style={{ marginTop: 14 }}>
              {(alerts ?? []).length === 0 ? (
                <p className="muted small">{t('home.noAlerts')}</p>
              ) : (
                (alerts ?? []).slice(0, 5).map((alert) => (
                  <div key={alert.product_id} className="row-between">
                    <div className="grow">
                      <strong className="truncate" style={{ display: 'block' }}>
                        {alert.name}
                      </strong>
                      <span className="small muted">
                        {qty(alert.quantity_milli, alert.unit)} · {t('home.restockHint')}
                      </span>
                    </div>
                    <Badge tone={alert.negative ? 'danger' : 'warning'} icon={<AlertTriangle className="icon" aria-hidden="true" />}>
                      {alert.negative ? t('status.low') : t('status.watch')}
                    </Badge>
                  </div>
                ))
              )}
              <Link to="/alerts" className="btn btn-ghost btn-sm" style={{ justifyContent: 'flex-start' }}>
                <ArrowRight className="icon" aria-hidden="true" />
                <span>{t('home.viewAllAlerts', { count: alerts?.length ?? 0 })}</span>
              </Link>
            </div>
          </Card>
        </div>
      </div>

      <Card>
        <SectionHeader title={t('home.quickActions')} />
        <div className="row" style={{ marginTop: 14 }}>
          <Link to="/pos" className="btn btn-primary btn-md">
            <ShoppingCart className="icon" aria-hidden="true" />
            <span>{t('home.newSale')}</span>
          </Link>
          <Link to="/customers" className="btn btn-secondary btn-md">
            <CreditCard className="icon" aria-hidden="true" />
            <span>{t('home.collectPayment')}</span>
          </Link>
          <Link to="/suppliers" className="btn btn-secondary btn-md">
            <Package className="icon" aria-hidden="true" />
            <span>{t('home.orderSupplier')}</span>
          </Link>
          <Link to="/reports" className="btn btn-secondary btn-md">
            <TrendingUp className="icon" aria-hidden="true" />
            <span>{t('nav.reports')}</span>
          </Link>
        </div>
      </Card>
      {docStatusTone('issued') === 'success' && paymentStatusTone('paid') === 'success' ? null : null}
    </div>
  )
}
