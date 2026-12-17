import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Download, FileJson } from 'lucide-react'
import { fetchBlob, unwrap } from '@managie/api-client'
import { Badge, Button, Card, EmptyState, InlineAlert, PageHeader, SectionHeader, Skeleton, useToast } from '@managie/ui-web'
import { API_URL, api, apiBridge, tokens } from '@/lib/api'
import { errorMessage, methodLabel, startOfDayIso } from '@/lib/format'
import { useI18n } from '@/lib/i18n'

type Period = 1 | 7 | 30

export function ReportsPage() {
  const { t, money, number } = useI18n()
  const toast = useToast()
  const [period, setPeriod] = useState<Period>(1)
  const from = startOfDayIso(period - 1)

  const summaryQuery = useQuery({ queryKey: ['reports', 'summary', from], queryFn: async () => unwrap(await api.GET('/v1/reports/summary', { params: { query: { from } } })) })
  const tvaQuery = useQuery({ queryKey: ['reports', 'tva', from], queryFn: async () => unwrap(await api.GET('/v1/reports/tva', { params: { query: { from } } })) })
  const ageingQuery = useQuery({ queryKey: ['reports', 'ageing'], queryFn: async () => unwrap(await api.GET('/v1/reports/ageing')) })
  const valuationQuery = useQuery({ queryKey: ['reports', 'valuation'], queryFn: async () => unwrap(await api.GET('/v1/reports/valuation')) })

  const summary = summaryQuery.data
  const tva = tvaQuery.data
  const ageing = ageingQuery.data
  const valuation = valuationQuery.data

  const maxDaily = useMemo(() => Math.max(...(summary?.daily ?? []).map((d) => d.total), 1), [summary])

  const download = async (path: string, filename: string) => {
    try {
      const blob = await fetchBlob(API_URL, tokens, apiBridge.businessId, path)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
    } catch (err) {
      toast.error(errorMessage(t, err))
    }
  }

  const error = summaryQuery.error ?? tvaQuery.error ?? ageingQuery.error ?? valuationQuery.error
  const periodLabel = period === 1 ? t('reports.periodToday') : period === 7 ? t('reports.period7') : t('reports.period30')

  return (
    <div className="page">
      <PageHeader
        title={t('reports.title')}
        description={t('reports.overline')}
        actions={
          <>
            <div className="pill-toggle" role="group" aria-label={t('reports.salesByPeriod')}>
              {([1, 7, 30] as const).map((value) => (
                <button key={value} type="button" aria-pressed={period === value} onClick={() => setPeriod(value)}>
                  {value === 1 ? t('reports.periodToday') : value === 7 ? t('reports.period7') : t('reports.period30')}
                </button>
              ))}
            </div>
            <Button variant="secondary" icon={<Download className="icon" aria-hidden="true" />} onClick={() => void download(`/v1/reports/export.csv?type=sales&from=${encodeURIComponent(from)}`, 'ventes.csv')}>
              {t('reports.exportCsv')}
            </Button>
            <Button variant="secondary" icon={<FileJson className="icon" aria-hidden="true" />} onClick={() => void download(`/v1/reports/export.json?from=${encodeURIComponent(from)}`, 'rapport.json')}>
              {t('reports.exportJson')}
            </Button>
          </>
        }
      />
      {error ? <InlineAlert tone="danger">{errorMessage(t, error)}</InlineAlert> : null}

      <section className="kpi-grid" aria-label={t('reports.title')}>
        <div className="kpi">
          <span className="kpi-label">{t('reports.revenue')} · {periodLabel}</span>
          {summaryQuery.isLoading ? <Skeleton className="h-8" /> : <span className="kpi-value">{money(summary?.total_gross ?? 0)}</span>}
          <span className="kpi-sub">{t('reports.salesCount')}: {summary?.sales_count ?? 0}</span>
        </div>
        <div className="kpi">
          <span className="kpi-label">{t('invoices.net')}</span>
          {summaryQuery.isLoading ? <Skeleton className="h-8" /> : <span className="kpi-value">{money(summary?.total_net ?? 0)}</span>}
        </div>
        <div className="kpi">
          <span className="kpi-label">{t('reports.vatCollected')}</span>
          {summaryQuery.isLoading ? <Skeleton className="h-8" /> : <span className="kpi-value">{money(summary?.total_tax ?? 0)}</span>}
        </div>
        <div className="kpi">
          <span className="kpi-label">{t('reports.averageBasket')}</span>
          {summaryQuery.isLoading ? (
            <Skeleton className="h-8" />
          ) : (
            <span className="kpi-value">{money(summary && summary.sales_count > 0 ? Math.round(summary.total_gross / summary.sales_count) : 0)}</span>
          )}
        </div>
      </section>

      <div className="grid-main">
        <Card>
          <SectionHeader title={t('reports.daily')} />
          {summaryQuery.isLoading ? (
            <Skeleton className="h-40" />
          ) : (summary?.daily ?? []).length === 0 ? (
            <EmptyState title={t('reports.noData')} />
          ) : (
            <div className="chart" role="img" aria-label={t('reports.daily')}>
              {(summary?.daily ?? []).map((point) => (
                <div className="chart-col" key={point.day} title={`${point.day}: ${money(point.total)}`}>
                  <div className="chart-bar" style={{ height: `${Math.max(3, Math.round((point.total / maxDaily) * 100))}%` }} />
                  <span className="chart-label">{point.day.slice(8, 10)}/{point.day.slice(5, 7)}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
        <Card>
          <SectionHeader title={t('reports.paymentMethods')} />
          <div className="bar-list" style={{ marginTop: 14 }}>
            {(summary?.by_method ?? []).length === 0 ? (
              <p className="muted small">{t('reports.noData')}</p>
            ) : (
              (summary?.by_method ?? []).map((item) => {
                const max = Math.max(...(summary?.by_method ?? []).map((m) => m.amount), 1)
                return (
                  <div className="bar-row" key={item.method}>
                    <span>{methodLabel(t, item.method)}</span>
                    <span className="mono">
                      {money(item.amount)} · {item.count}
                    </span>
                    <span className="bar-track">
                      <span className="bar-fill" style={{ width: `${Math.max(4, Math.round((item.amount / max) * 100))}%` }} />
                    </span>
                  </div>
                )
              })
            )}
          </div>
        </Card>
      </div>

      <Card className="card-flush">
        <div className="card-pad">
          <SectionHeader title={t('reports.topProducts')} />
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>{t('table.product')}</th>
                <th className="right">{t('reports.quantitySold')}</th>
                <th className="right">{t('table.total')}</th>
                <th className="right">{t('reports.grossMargin')}</th>
              </tr>
            </thead>
            <tbody>
              {(summary?.top_products ?? []).length === 0 ? (
                <tr>
                  <td colSpan={4} className="muted">
                    {t('reports.noData')}
                  </td>
                </tr>
              ) : (
                (summary?.top_products ?? []).map((item) => (
                  <tr key={item.name}>
                    <td>
                      <strong>{item.name}</strong>
                    </td>
                    <td className="numeric">{number(item.quantity_milli / 1000, 2)}</td>
                    <td className="numeric">{money(item.revenue_gross)}</td>
                    <td className="numeric">{money(item.margin)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid-main">
        <Card className="card-flush">
          <div className="card-pad">
            <SectionHeader title={t('reports.vatCollected')} />
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t('settings.tva')}</th>
                  <th className="right">{t('reports.taxBase')}</th>
                  <th className="right">{t('pos.tva')}</th>
                  <th className="right">{t('invoices.gross')}</th>
                </tr>
              </thead>
              <tbody>
                {(tva?.lines ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={4} className="muted">
                      {t('reports.noData')}
                    </td>
                  </tr>
                ) : (
                  (tva?.lines ?? []).map((line) => (
                    <tr key={`${line.tax_rate_id}-${line.tax_bp}`}>
                      <td>
                        <strong>{line.tax_bp <= 0 ? t('invoices.notSubjectToTva') : `${line.tax_bp / 100} %`}</strong>
                      </td>
                      <td className="numeric">{money(line.net)}</td>
                      <td className="numeric">{money(line.tax)}</td>
                      <td className="numeric">{money(line.gross)}</td>
                    </tr>
                  ))
                )}
              </tbody>
              {tva && tva.lines.length > 0 ? (
                <tfoot>
                  <tr>
                    <td>
                      <strong>{t('pos.total')}</strong>
                    </td>
                    <td className="numeric">
                      <strong>{money(tva.total_net)}</strong>
                    </td>
                    <td className="numeric">
                      <strong>{money(tva.total_tax)}</strong>
                    </td>
                    <td className="numeric">
                      <strong>{money(tva.total_gross)}</strong>
                    </td>
                  </tr>
                </tfoot>
              ) : null}
            </table>
          </div>
        </Card>
        <Card>
          <SectionHeader
            title={t('reports.valuation')}
            actions={
              <Button variant="secondary" size="sm" icon={<Download className="icon" aria-hidden="true" />} onClick={() => void download('/v1/reports/export.csv?type=stock', 'stock.csv')}>
                CSV
              </Button>
            }
          />
          <div className="stack" style={{ marginTop: 14 }}>
            <div className="summary-row">
              <span>{t('stock.stockValue')}</span>
              <strong className="mono">{money(valuation?.total_value ?? 0)}</strong>
            </div>
            <div className="summary-row">
              <span>{t('stock.productsCount')}</span>
              <span className="mono">{valuation?.product_count ?? 0}</span>
            </div>
            <div className="summary-row">
              <span>{t('home.lowStockAlerts')}</span>
              <span className="mono">{valuation?.low_stock_count ?? 0}</span>
            </div>
            <div className="summary-row">
              <span>{t('stock.negativeWarning').split('.')[0]}</span>
              <span className="mono">{valuation?.negative_count ?? 0}</span>
            </div>
          </div>
        </Card>
      </div>

      <Card className="card-flush">
        <div className="card-pad">
          <SectionHeader
            title={t('reports.ageing')}
            actions={
              <Button variant="secondary" size="sm" icon={<Download className="icon" aria-hidden="true" />} onClick={() => void download('/v1/reports/export.csv?type=ageing', 'balance-agee.csv')}>
                CSV
              </Button>
            }
          />
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>{t('table.client')}</th>
                <th className="right">{t('reports.current')}</th>
                <th className="right">1–30</th>
                <th className="right">31–60</th>
                <th className="right">61+</th>
                <th className="right">{t('table.total')}</th>
              </tr>
            </thead>
            <tbody>
              {(ageing?.customers ?? []).length === 0 ? (
                <tr>
                  <td colSpan={6} className="muted">
                    {t('reports.noData')}
                  </td>
                </tr>
              ) : (
                (ageing?.customers ?? []).map((row) => (
                  <tr key={row.customer_id ?? row.customer_name ?? 'unknown'}>
                    <td>
                      <strong>{row.customer_name ?? '—'}</strong>
                      {row.days_61_plus > 0 ? (
                        <Badge tone="danger" className="ms-2">
                          {t('customers.overdue')}
                        </Badge>
                      ) : null}
                    </td>
                    <td className="numeric">{money(row.current)}</td>
                    <td className="numeric">{money(row.days_1_30)}</td>
                    <td className="numeric">{money(row.days_31_60)}</td>
                    <td className="numeric">{money(row.days_61_plus)}</td>
                    <td className="numeric">
                      <strong>{money(row.total)}</strong>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {ageing && ageing.customers.length > 0 ? (
              <tfoot>
                <tr>
                  <td>
                    <strong>{t('pos.total')}</strong>
                  </td>
                  <td className="numeric">
                    <strong>{money(ageing.total_current)}</strong>
                  </td>
                  <td className="numeric">
                    <strong>{money(ageing.total_days_1_30)}</strong>
                  </td>
                  <td className="numeric">
                    <strong>{money(ageing.total_days_31_60)}</strong>
                  </td>
                  <td className="numeric">
                    <strong>{money(ageing.total_days_61_plus)}</strong>
                  </td>
                  <td className="numeric">
                    <strong>{money(ageing.total)}</strong>
                  </td>
                </tr>
              </tfoot>
            ) : null}
          </table>
        </div>
      </Card>
    </div>
  )
}
