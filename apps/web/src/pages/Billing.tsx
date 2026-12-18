import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CreditCard, Landmark, Receipt, Wallet } from 'lucide-react'
import { unwrap, type Schemas } from '@managie/api-client'
import { Badge, Button, Card, InlineAlert, PageHeader, SectionHeader, Skeleton, useToast } from '@managie/ui-web'
import { api, fetchApiBlob } from '@/lib/api'
import { errorMessage } from '@/lib/format'
import { useI18n } from '@/lib/i18n'
import { useSession } from '@/lib/session'

type Subscription = Schemas['SubscriptionView']
type Invoice = Schemas['InvoiceView']
type Payment = Schemas['PaymentView']
type CheckoutResult = Schemas['CheckoutResponse']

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

function openBlobInNewTab(blob: Blob) {
  const url = URL.createObjectURL(blob)
  window.open(url, '_blank', 'noopener')
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

const STATUS_TONE = { trialing: 'info', active: 'success', grace: 'warning', read_only: 'danger', demo: 'neutral' } as const

export function BillingPage() {
  const { t, money, date, locale } = useI18n()
  const { role } = useSession()
  const toast = useToast()
  const queryClient = useQueryClient()
  const [planId, setPlanId] = useState('')
  const [method, setMethod] = useState<'transfer' | 'cash_agency' | 'card'>('transfer')
  const [busy, setBusy] = useState(false)
  const [checkoutError, setCheckoutError] = useState<string | null>(null)
  const [lastCheckout, setLastCheckout] = useState<CheckoutResult | null>(null)

  const subscriptionQuery = useQuery({
    queryKey: ['billing', 'subscription'],
    queryFn: async () => unwrap(await api.GET('/v1/billing/subscription')),
  })
  const invoicesQuery = useQuery({
    queryKey: ['billing', 'invoices'],
    queryFn: async () => unwrap(await api.GET('/v1/billing/invoices')),
  })
  const paymentsQuery = useQuery({
    queryKey: ['billing', 'payments'],
    queryFn: async () => unwrap(await api.GET('/v1/billing/payments')),
  })

  const sub: Subscription | undefined = subscriptionQuery.data
  const invoices: Invoice[] = invoicesQuery.data ?? []
  const payments: Payment[] = paymentsQuery.data ?? []
  const isOwner = role === 'owner'
  const selectedPlan = planId || sub?.plan_id || ''
  const error = subscriptionQuery.error ?? invoicesQuery.error ?? paymentsQuery.error

  const checkout = async () => {
    if (!selectedPlan) return
    setBusy(true)
    setCheckoutError(null)
    try {
      const result = unwrap(
        await api.POST('/v1/billing/checkout', {
          body: { plan_id: selectedPlan, method, idempotency_key: crypto.randomUUID() },
        }),
      )
      setLastCheckout(result)
      if (result.redirect_url) {
        toast.success(t('billing.cardRedirect'))
        window.location.href = result.redirect_url
        return
      }
      toast.success(t('billing.checkoutDone'))
      await queryClient.invalidateQueries({ queryKey: ['billing'] })
    } catch (err) {
      setCheckoutError(errorMessage(t, err))
    } finally {
      setBusy(false)
    }
  }

  const printInvoice = async (invoice: Invoice) => {
    try {
      const blob = await fetchApiBlob(`/v1/billing/invoices/${invoice.id}/print?lang=${locale}`)
      openBlobInNewTab(blob)
    } catch (err) {
      toast.error(errorMessage(t, err))
    }
  }

  const status = sub?.status ?? 'trialing'
  const statusLabel = t(`billing.statusLabels.${status}`)
  const tone = (STATUS_TONE as Record<string, 'neutral' | 'success' | 'warning' | 'danger' | 'info'>)[status] ?? 'neutral'

  return (
    <div className="page">
      <PageHeader title={t('billing.title')} description={t('billing.overline')} />
      {error ? <InlineAlert tone="danger">{errorMessage(t, error)}</InlineAlert> : null}
      {subscriptionQuery.isLoading ? <Skeleton /> : null}

      {sub ? (
        <>
          {status === 'grace' && sub.grace_until ? (
            <InlineAlert tone="warning">{t('billing.warnings.grace', { date: date(sub.grace_until) })}</InlineAlert>
          ) : null}
          {status === 'read_only' ? <InlineAlert tone="danger">{t('billing.warnings.read_only')}</InlineAlert> : null}
          {status === 'trialing' && sub.trial_ends ? (
            <InlineAlert tone="info">{t('billing.warnings.trial', { date: date(sub.trial_ends) })}</InlineAlert>
          ) : null}

          <div className="billing-grid">
            <Card>
              <SectionHeader title={t('billing.currentPlan')} />
              <div className="billing-plan-head">
                <div className="billing-plan-name">{sub.plan_name}</div>
                <Badge tone={tone}>{statusLabel}</Badge>
              </div>
              <dl className="billing-kv">
                {sub.paid_through ? (
                  <>
                    <dt>{t('billing.paidThrough')}</dt>
                    <dd>{date(sub.paid_through)}</dd>
                  </>
                ) : null}
                {sub.trial_ends && status === 'trialing' ? (
                  <>
                    <dt>{t('billing.trialEnds')}</dt>
                    <dd>{date(sub.trial_ends)}</dd>
                  </>
                ) : null}
                {sub.grace_until && status === 'grace' ? (
                  <>
                    <dt>{t('billing.graceUntil')}</dt>
                    <dd>{date(sub.grace_until)}</dd>
                  </>
                ) : null}
              </dl>
            </Card>

            {isOwner ? (
              <Card>
                <SectionHeader title={t('billing.choosePlan')} />
                <div className="billing-plans">
                  {sub.plans.map((plan) => {
                    const active = selectedPlan === plan.id
                    return (
                      <button
                        key={plan.id}
                        type="button"
                        className={`billing-plan-option${active ? ' is-selected' : ''}`}
                        aria-pressed={active}
                        onClick={() => setPlanId(plan.id)}
                      >
                        <div className="billing-plan-name">{locale === 'ar' && plan.name_ar ? plan.name_ar : plan.name}</div>
                        <div className="billing-plan-price mono">
                          {plan.price_cents === 0 ? t('billing.free') : `${money(plan.price_cents)} ${t('billing.perMonth')}`}
                        </div>
                        {plan.description ? <div className="billing-plan-desc">{plan.description}</div> : null}
                        <div className="billing-plan-period">{plan.period_months} {t('billing.month')}</div>
                      </button>
                    )
                  })}
                </div>
              </Card>
            ) : (
              <Card>
                <InlineAlert tone="info">{t('billing.ownerOnly')}</InlineAlert>
              </Card>
            )}
          </div>

          {isOwner ? (
            <Card>
              <SectionHeader title={t('billing.method')} />
              <div className="billing-methods">
                <button type="button" className={`billing-method${method === 'transfer' ? ' is-selected' : ''}`} aria-pressed={method === 'transfer'} onClick={() => setMethod('transfer')}>
                  <Landmark size={18} aria-hidden="true" />
                  {t('billing.transfer')}
                </button>
                <button type="button" className={`billing-method${method === 'cash_agency' ? ' is-selected' : ''}`} aria-pressed={method === 'cash_agency'} onClick={() => setMethod('cash_agency')}>
                  <Wallet size={18} aria-hidden="true" />
                  {t('billing.cash_agency')}
                </button>
                <button
                  type="button"
                  className={`billing-method${method === 'card' ? ' is-selected' : ''}`}
                  aria-pressed={method === 'card'}
                  disabled={!sub.card_enabled}
                  onClick={() => setMethod('card')}
                >
                  <CreditCard size={18} aria-hidden="true" />
                  {t('billing.card')}
                </button>
              </div>
              {!sub.card_enabled ? <p className="billing-hint">{t('billing.cardUnavailable')}</p> : null}
              {checkoutError ? <InlineAlert tone="danger">{checkoutError}</InlineAlert> : null}
              <div className="billing-actions">
                <Button onClick={() => void checkout()} loading={busy} disabled={!selectedPlan} icon={<CreditCard size={16} aria-hidden="true" />}>
                  {t('billing.payNow')}
                </Button>
              </div>
              {lastCheckout?.payment ? (
                <div className="billing-instructions">
                  <InlineAlert tone="success">
                    {lastCheckout.instructions ?? (method === 'card' ? t('billing.cardRedirect') : t('billing.checkoutDone'))}
                  </InlineAlert>
                  <dl className="billing-kv">
                    <dt>{t('billing.reference')}</dt>
                    <dd className="mono">{lastCheckout.payment.reference}</dd>
                    <dt>{t('billing.table.ttc')}</dt>
                    <dd className="mono">{money(lastCheckout.payment.amount)}</dd>
                  </dl>
                  <p className="billing-hint">{t('billing.referenceNote')}</p>
                </div>
              ) : null}
              {method !== 'card' && sub.bank.configured ? (
                <div className="billing-bank">
                  <h3>{t('billing.bankDetails')}</h3>
                  <dl className="billing-kv">
                    <dt>{t('billing.bankName')}</dt>
                    <dd>{sub.bank.bank_name}</dd>
                    <dt>{t('billing.beneficiary')}</dt>
                    <dd>{sub.bank.beneficiary}</dd>
                    <dt>{t('billing.rib')}</dt>
                    <dd className="mono">{sub.bank.rib}</dd>
                  </dl>
                  <p className="billing-hint">{method === 'cash_agency' ? t('billing.instructionsCash') : t('billing.instructionsTransfer')}</p>
                </div>
              ) : null}
            </Card>
          ) : null}

          <Card className="card-flush">
            <div className="card-pad">
              <SectionHeader title={t('billing.invoices')} />
            </div>
            <div className="table-wrap">
              {invoicesQuery.isLoading ? (
                <div className="card-pad">
                  <Skeleton />
                </div>
              ) : invoices.length === 0 ? (
                <div className="card-pad billing-empty">{t('billing.noInvoices')}</div>
              ) : (
                <table className="table">
                  <thead>
                    <tr>
                      <th>{t('billing.table.number')}</th>
                      <th>{t('billing.table.date')}</th>
                      <th>{t('billing.table.plan')}</th>
                      <th>{t('billing.table.ht')}</th>
                      <th>{t('billing.table.tva')}</th>
                      <th>{t('billing.table.ttc')}</th>
                      <th>{t('billing.table.status')}</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {invoices.map((invoice) => (
                      <tr key={invoice.id}>
                        <td className="mono">{invoice.number}</td>
                        <td>{date(invoice.issued_at)}</td>
                        <td>{invoice.plan_name}</td>
                        <td className="mono">{money(invoice.price_ht)}</td>
                        <td className="mono">{money(invoice.price_tva)}</td>
                        <td className="mono">{money(invoice.price_ttc)}</td>
                        <td>
                          <Badge tone={invoice.status === 'paid' ? 'success' : invoice.status === 'void' ? 'danger' : 'warning'}>
                            {t(`billing.invoiceStatus.${invoice.status}`)}
                          </Badge>
                        </td>
                        <td>
                          <Button variant="secondary" size="sm" onClick={() => void printInvoice(invoice)} icon={<Receipt size={14} aria-hidden="true" />}>
                            {t('billing.print')}
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </Card>

          <Card className="card-flush">
            <div className="card-pad">
              <SectionHeader title={t('billing.payments')} />
            </div>
            <div className="table-wrap">
              {payments.length === 0 ? (
                <div className="card-pad billing-empty">{t('billing.noPayments')}</div>
              ) : (
                <table className="table">
                  <thead>
                    <tr>
                      <th>{t('billing.table.reference')}</th>
                      <th>{t('billing.table.date')}</th>
                      <th>{t('billing.table.method')}</th>
                      <th>{t('billing.table.amount')}</th>
                      <th>{t('billing.table.status')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.slice(0, 25).map((payment) => (
                      <tr key={payment.id}>
                        <td className="mono">{payment.reference}</td>
                        <td>{date(payment.created_at)}</td>
                        <td>{t(payment.method === 'card' ? 'billing.card' : payment.method === 'cash_agency' ? 'billing.cash_agency' : 'billing.transfer')}</td>
                        <td className="mono">{money(payment.amount)}</td>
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
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </Card>
        </>
      ) : null}
    </div>
  )
}

export { downloadBlob }
