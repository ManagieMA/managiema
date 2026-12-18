import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, MessageCircle, RefreshCw } from 'lucide-react'
import { ApiError, unwrap, type Schemas } from '@managie/api-client'
import { Badge, Button, Card, InlineAlert, PageHeader, SectionHeader, Skeleton, Textarea, useToast } from '@managie/ui-web'
import { api, fetchApiBlob } from '@/lib/api'
import { errorMessage, moneyToInput } from '@/lib/format'
import { useI18n } from '@/lib/i18n'

type Overview = Schemas['AdminOverview']
type AdminPayment = Schemas['AdminPaymentRow']
type ImportResult = Schemas['ImportTransfersResult']

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export function AdminBillingPage() {
  const { t, money, date } = useI18n()
  const toast = useToast()
  const queryClient = useQueryClient()
  const [filter, setFilter] = useState<'all' | 'pending' | 'failed'>('all')
  const [csv, setCsv] = useState('')
  const [importResult, setImportResult] = useState<ImportResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [adjustBusiness, setAdjustBusiness] = useState('')
  const [adjustDate, setAdjustDate] = useState('')
  const [adjustPlan, setAdjustPlan] = useState('')
  const [adjustNote, setAdjustNote] = useState('')
  const [actionError, setActionError] = useState<string | null>(null)

  const overviewQuery = useQuery({
    queryKey: ['admin', 'billing', 'overview'],
    queryFn: async () => unwrap(await api.GET('/v1/admin/billing/overview')),
    retry: false,
  })
  const forbidden = overviewQuery.error instanceof ApiError && overviewQuery.error.status === 403
  const overview: Overview | undefined = overviewQuery.data

  const paymentsQuery = useQuery({
    queryKey: ['admin', 'billing', 'payments', filter],
    enabled: Boolean(overview),
    queryFn: async () =>
      unwrap(
        await api.GET('/v1/admin/billing/payments', {
          params: { query: filter === 'all' ? {} : { status: filter } },
        }),
      ),
  })
  const payments: AdminPayment[] = paymentsQuery.data ?? []

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['admin', 'billing'] })
  }

  const confirmPayment = async (payment: AdminPayment) => {
    setActionError(null)
    setBusy(true)
    try {
      unwrap(await api.POST('/v1/admin/billing/payments/{id}/confirm', { params: { path: { id: payment.id } }, body: { provider_ref: null } }))
      toast.success(t('adminBilling.confirmed'))
      await refresh()
    } catch (err) {
      setActionError(errorMessage(t, err))
    } finally {
      setBusy(false)
    }
  }

  const refundPayment = async (payment: AdminPayment) => {
    const raw = window.prompt(t('adminBilling.refundPrompt'), moneyToInput(payment.amount))
    if (!raw) return
    const amount = Math.round(Number(raw.replace(',', '.')) * 100)
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error(t('common.invalidValue'))
      return
    }
    setActionError(null)
    setBusy(true)
    try {
      unwrap(await api.POST('/v1/admin/billing/payments/{id}/refund', { params: { path: { id: payment.id } }, body: { amount, reason: 'admin refund' } }))
      toast.success(t('adminBilling.refunded'))
      await refresh()
    } catch (err) {
      setActionError(errorMessage(t, err))
    } finally {
      setBusy(false)
    }
  }

  const importCsv = async () => {
    setActionError(null)
    setBusy(true)
    try {
      const result = unwrap(await api.POST('/v1/admin/billing/transfers/import', { body: { csv } }))
      setImportResult(result)
      await refresh()
    } catch (err) {
      setActionError(errorMessage(t, err))
    } finally {
      setBusy(false)
    }
  }

  const adjust = async () => {
    setActionError(null)
    if (!adjustBusiness.trim() || !adjustDate.trim() || !adjustNote.trim()) {
      setActionError(t('common.invalidValue'))
      return
    }
    setBusy(true)
    try {
      unwrap(
        await api.POST('/v1/admin/billing/subscriptions/{business_id}/adjust', {
          params: { path: { business_id: adjustBusiness.trim() } },
          body: { paid_through: adjustDate.trim(), plan_id: adjustPlan.trim() || null, note: adjustNote.trim() },
        }),
      )
      toast.success(t('adminBilling.adjusted'))
      setAdjustNote('')
      await refresh()
    } catch (err) {
      setActionError(errorMessage(t, err))
    } finally {
      setBusy(false)
    }
  }

  const exportCsv = async () => {
    try {
      const blob = await fetchApiBlob('/v1/admin/billing/export.csv')
      downloadBlob(blob, 'managie-billing.csv')
    } catch (err) {
      toast.error(errorMessage(t, err))
    }
  }

  if (forbidden) {
    return (
      <div className="page">
        <PageHeader title={t('adminBilling.title')} description={t('adminBilling.overline')} />
        <InlineAlert tone="danger">{t('adminBilling.forbidden')}</InlineAlert>
      </div>
    )
  }

  return (
    <div className="page">
      <PageHeader
        title={t('adminBilling.title')}
        description={t('adminBilling.overline')}
        actions={
          <Button variant="secondary" onClick={() => void refresh()} icon={<RefreshCw size={15} aria-hidden="true" />}>
            {t('common.refresh')}
          </Button>
        }
      />
      {overviewQuery.error ? <InlineAlert tone="danger">{errorMessage(t, overviewQuery.error)}</InlineAlert> : null}
      {actionError ? <InlineAlert tone="danger">{actionError}</InlineAlert> : null}
      {overviewQuery.isLoading ? <Skeleton /> : null}

      {overview ? (
        <>
          <div className="billing-grid">
            <Card>
              <SectionHeader title={t('adminBilling.totalNet')} />
              <div className="billing-plan-price mono">{money(overview.total_net)}</div>
            </Card>
            <Card>
              <SectionHeader title={t('adminBilling.pending')} />
              <div className="billing-plan-price mono">{overview.pending_payments.length}</div>
              <div className="billing-actions">
                <Button variant="secondary" size="sm" onClick={() => void exportCsv()} icon={<Download size={14} aria-hidden="true" />}>
                  {t('adminBilling.exportCsv')}
                </Button>
              </div>
            </Card>
          </div>

          {overview.pending_payments.length > 0 ? (
            <Card className="card-flush">
              <div className="card-pad">
                <SectionHeader title={t('adminBilling.pending')} />
              </div>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{t('adminBilling.business')}</th>
                      <th>{t('billing.table.reference')}</th>
                      <th>{t('billing.table.method')}</th>
                      <th>{t('billing.table.amount')}</th>
                      <th>{t('billing.table.date')}</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {overview.pending_payments.map((payment) => (
                      <tr key={payment.id}>
                        <td>{payment.business_name}</td>
                        <td className="mono">{payment.reference}</td>
                        <td>{t(payment.method === 'card' ? 'billing.card' : payment.method === 'cash_agency' ? 'billing.cash_agency' : 'billing.transfer')}</td>
                        <td className="mono">{money(payment.amount)}</td>
                        <td>{date(payment.created_at)}</td>
                        <td>
                          <Button size="sm" loading={busy} onClick={() => void confirmPayment(payment)}>
                            {t('adminBilling.confirm')}
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          ) : null}

          <Card>
            <SectionHeader title={t('adminBilling.importTitle')} />
            <p className="billing-hint">{t('adminBilling.importHint')}</p>
            <Textarea value={csv} onChange={(event) => setCsv(event.target.value)} placeholder={t('adminBilling.importPlaceholder')} rows={4} />
            <div className="billing-actions">
              <Button variant="secondary" loading={busy} disabled={!csv.trim()} onClick={() => void importCsv()}>
                {t('adminBilling.importAction')}
              </Button>
            </div>
            {importResult ? (
              <InlineAlert tone="info">
                {t('adminBilling.importResult', {
                  confirmed: importResult.confirmed,
                  mismatched: importResult.mismatched,
                  unknown: importResult.unknown,
                  skipped: importResult.skipped,
                })}
              </InlineAlert>
            ) : null}
          </Card>

          <Card className="card-flush">
            <div className="card-pad">
              <SectionHeader title={t('adminBilling.payments')} />
              <div className="billing-methods">
                {(['all', 'pending', 'failed'] as const).map((value) => (
                  <button
                    key={value}
                    type="button"
                    className={`billing-method${filter === value ? ' is-selected' : ''}`}
                    aria-pressed={filter === value}
                    onClick={() => setFilter(value)}
                  >
                    {t(value === 'all' ? 'adminBilling.filterAll' : value === 'pending' ? 'adminBilling.filterPending' : 'adminBilling.filterFailed')}
                  </button>
                ))}
              </div>
            </div>
            <div className="table-wrap">
              {payments.length === 0 ? (
                <div className="card-pad billing-empty">{t('adminBilling.empty')}</div>
              ) : (
                <table className="table">
                  <thead>
                    <tr>
                      <th>{t('adminBilling.business')}</th>
                      <th>{t('billing.table.reference')}</th>
                      <th>{t('billing.table.amount')}</th>
                      <th>{t('billing.table.method')}</th>
                      <th>{t('billing.table.status')}</th>
                      <th>{t('billing.table.date')}</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {payments.slice(0, 100).map((payment) => (
                      <tr key={payment.id}>
                        <td>{payment.business_name}</td>
                        <td className="mono">{payment.reference}</td>
                        <td className="mono">{money(payment.amount)}</td>
                        <td>{payment.method}</td>
                        <td>
                          <Badge
                            tone={
                              payment.status === 'succeeded'
                                ? 'success'
                                : payment.status === 'pending'
                                  ? 'warning'
                                  : payment.status === 'failed'
                                    ? 'danger'
                                    : 'neutral'
                            }
                          >
                            {t(`billing.paymentStatus.${payment.status}`)}
                          </Badge>
                        </td>
                        <td>{date(payment.created_at)}</td>
                        <td>
                          <div className="billing-row-actions">
                            {payment.status === 'pending' && payment.method !== 'card' ? (
                              <Button size="sm" loading={busy} onClick={() => void confirmPayment(payment)}>
                                {t('adminBilling.confirm')}
                              </Button>
                            ) : null}
                            {payment.status === 'succeeded' || payment.status === 'partially_refunded' ? (
                              <Button size="sm" variant="secondary" loading={busy} onClick={() => void refundPayment(payment)}>
                                {t('adminBilling.refund')}
                              </Button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </Card>

          <Card>
            <SectionHeader title={t('adminBilling.revenue')} />
            {overview.revenue_by_month.length === 0 ? (
              <p className="billing-hint">{t('adminBilling.empty')}</p>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{t('adminBilling.month')}</th>
                      <th>{t('adminBilling.gross')}</th>
                      <th>{t('adminBilling.refunds')}</th>
                      <th>{t('adminBilling.net')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.revenue_by_month.map((row) => (
                      <tr key={row.month}>
                        <td className="mono">{row.month}</td>
                        <td className="mono">{money(row.gross)}</td>
                        <td className="mono">{money(row.refunds)}</td>
                        <td className="mono">{money(row.net)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card className="card-flush">
            <div className="card-pad">
              <SectionHeader title={t('adminBilling.reminders')} />
            </div>
            <div className="table-wrap">
              {overview.subscriptions.length === 0 ? (
                <div className="card-pad billing-empty">{t('adminBilling.empty')}</div>
              ) : (
                <table className="table">
                  <thead>
                    <tr>
                      <th>{t('adminBilling.business')}</th>
                      <th>{t('billing.table.plan')}</th>
                      <th>{t('billing.status')}</th>
                      <th>{t('adminBilling.due')}</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {overview.subscriptions.map((item) => (
                      <tr key={item.business_id}>
                        <td>
                          <div>{item.business_name}</div>
                          <div className="billing-hint">{item.email ?? item.phone ?? item.business_id}</div>
                        </td>
                        <td>{item.plan_id}</td>
                        <td>
                          <Badge tone={item.status === 'active' ? 'success' : item.status === 'grace' ? 'warning' : item.status === 'read_only' ? 'danger' : 'info'}>
                            {t(`billing.statusLabels.${item.status}`)}
                          </Badge>
                        </td>
                        <td className="mono">{item.paid_through ?? item.trial_ends ?? '—'}</td>
                        <td>
                          {item.whatsapp_url ? (
                            <a className="btn btn-secondary btn-sm" href={item.whatsapp_url} target="_blank" rel="noreferrer">
                              <MessageCircle size={14} aria-hidden="true" />
                              {t('adminBilling.whatsapp')}
                            </a>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </Card>

          <Card>
            <SectionHeader title={t('adminBilling.adjustTitle')} />
            <div className="billing-adjust">
              <label>
                <span>{t('adminBilling.businessId')}</span>
                <input className="input" value={adjustBusiness} onChange={(event) => setAdjustBusiness(event.target.value)} placeholder="00000000-0000-0000-0000-000000000000" />
              </label>
              <label>
                <span>{t('adminBilling.paidThrough')}</span>
                <input className="input" value={adjustDate} onChange={(event) => setAdjustDate(event.target.value)} placeholder="2027-01-31" />
              </label>
              <label>
                <span>{t('billing.table.plan')}</span>
                <input className="input" value={adjustPlan} onChange={(event) => setAdjustPlan(event.target.value)} placeholder="pro" />
              </label>
              <label>
                <span>{t('adminBilling.note')}</span>
                <input className="input" value={adjustNote} onChange={(event) => setAdjustNote(event.target.value)} />
              </label>
            </div>
            <div className="billing-actions">
              <Button variant="secondary" loading={busy} onClick={() => void adjust()}>
                {t('adminBilling.adjustAction')}
              </Button>
            </div>
          </Card>
        </>
      ) : null}
    </div>
  )
}
