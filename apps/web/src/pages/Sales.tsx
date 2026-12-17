import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Eye, FileText, Receipt, Search } from 'lucide-react'
import { fetchBlob, unwrap } from '@managie/api-client'
import { Badge, Button, Card, Dialog, EmptyState, IconButton, InlineAlert, Input, PageHeader, Skeleton, useToast } from '@managie/ui-web'
import { API_URL, api, apiBridge, tokens } from '@/lib/api'
import { errorMessage, methodLabel } from '@/lib/format'
import { useI18n } from '@/lib/i18n'

export function SalesPage() {
  const { t, money, qty, dateTime } = useI18n()
  const toast = useToast()
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const salesQuery = useQuery({ queryKey: ['sales'], queryFn: async () => unwrap(await api.GET('/v1/sales', { params: { query: { limit: 200 } } })) })
  const customersQuery = useQuery({ queryKey: ['customers'], queryFn: async () => unwrap(await api.GET('/v1/customers')) })
  const sales = salesQuery.data ?? []
  const customers = customersQuery.data ?? []
  const customerMap = useMemo(() => new Map(customers.map((customer) => [customer.id, customer])), [customers])

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return sales.filter((detail) => {
      if (!needle) return true
      const customer = detail.sale.customer_id ? customerMap.get(detail.sale.customer_id) : null
      return (
        detail.sale.ref_.toLowerCase().includes(needle) ||
        (customer?.name ?? '').toLowerCase().includes(needle) ||
        (detail.invoice_number ?? '').toLowerCase().includes(needle)
      )
    })
  }, [sales, search, customerMap])

  const selected = sales.find((detail) => detail.sale.id === selectedId) ?? null

  const openPdf = async (invoiceId: string) => {
    try {
      const blob = await fetchBlob(API_URL, tokens, apiBridge.businessId, `/v1/documents/${invoiceId}/pdf`)
      const url = URL.createObjectURL(blob)
      window.open(url, '_blank', 'noopener,noreferrer')
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (err) {
      toast.error(errorMessage(t, err))
    }
  }

  return (
    <div className="page">
      <PageHeader title={t('sales.title')} description={t('sales.overline')} />
      {salesQuery.error ? <InlineAlert tone="danger">{errorMessage(t, salesQuery.error)}</InlineAlert> : null}
      <Card className="card-flush">
        <div className="card-pad">
          <div className="search-input" style={{ maxWidth: 380 }}>
            <Search className="icon" aria-hidden="true" />
            <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('sales.search')} aria-label={t('sales.search')} />
          </div>
        </div>
        <div className="table-wrap">
          {salesQuery.isLoading ? (
            <div className="card-pad stack">
              <Skeleton />
              <Skeleton />
              <Skeleton />
            </div>
          ) : filtered.length === 0 ? (
            <EmptyState icon={<Receipt className="icon" aria-hidden="true" />} title={t('sales.empty')} description={t('sales.emptyHint')} />
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>{t('sales.ref')}</th>
                  <th>{t('sales.date')}</th>
                  <th>{t('sales.customer')}</th>
                  <th>{t('sales.paymentMethod')}</th>
                  <th className="right">{t('sales.total')}</th>
                  <th className="right">{t('sales.paid')}</th>
                  <th>
                    <span className="sr-only">{t('common.actions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((detail) => {
                  const customer = detail.sale.customer_id ? customerMap.get(detail.sale.customer_id) : null
                  return (
                    <tr key={detail.sale.id}>
                      <td>
                        <strong className="mono">{detail.sale.ref_}</strong>
                        {detail.invoice_number ? <div className="small muted mono">{detail.invoice_number}</div> : null}
                      </td>
                      <td>{dateTime(detail.sale.at)}</td>
                      <td>{customer?.name ?? t('pos.walkIn')}</td>
                      <td>
                        <Badge tone="neutral">{methodLabel(t, detail.sale.payment_method)}</Badge>
                      </td>
                      <td className="numeric">{money(detail.sale.total)}</td>
                      <td className="numeric">
                        {money(detail.sale.paid)}
                        {detail.sale.change_due > 0 ? <div className="small muted">{t('pos.changeDue')}: {money(detail.sale.change_due)}</div> : null}
                      </td>
                      <td>
                        <div className="table-actions">
                          {detail.invoice_id ? (
                            <IconButton label={t('documents.pdf')} onClick={() => void openPdf(detail.invoice_id as string)}>
                              <FileText className="icon" aria-hidden="true" />
                            </IconButton>
                          ) : null}
                          <IconButton label={t('sales.viewReceipt')} onClick={() => setSelectedId(detail.sale.id)}>
                            <Eye className="icon" aria-hidden="true" />
                          </IconButton>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>
      </Card>

      <Dialog
        open={selected !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedId(null)
        }}
        title={selected ? `${t('sales.receipt')} · ${selected.sale.ref_}` : t('sales.receipt')}
        size="md"
        footer={
          <>
            {selected?.invoice_id ? (
              <Button variant="secondary" icon={<FileText className="icon" aria-hidden="true" />} onClick={() => void openPdf(selected.invoice_id as string)}>
                {t('documents.pdf')}
              </Button>
            ) : null}
            <Button onClick={() => setSelectedId(null)}>{t('common.close')}</Button>
          </>
        }
      >
        {selected ? (
          <div className="stack">
            <div className="row-between">
              <span className="muted small">{dateTime(selected.sale.at)}</span>
              {selected.invoice_number ? <Badge tone="info">{selected.invoice_number}</Badge> : null}
            </div>
            <table className="table">
              <tbody>
                {selected.lines.map((line) => (
                  <tr key={line.id}>
                    <td>
                      <strong>{line.name}</strong>
                      <div className="small muted">
                        {qty(line.quantity_milli, 'piece')} × {money(line.unit_price)}
                      </div>
                    </td>
                    <td className="numeric">{money(line.gross)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="totals-box">
              <div className="summary-row">
                <span>{t('pos.subtotal')}</span>
                <span className="mono">{money(selected.sale.subtotal)}</span>
              </div>
              <div className="summary-row">
                <span>{t('pos.tva')}</span>
                <span className="mono">{money(selected.sale.tax)}</span>
              </div>
              <div className="summary-row">
                <strong>{t('pos.total')}</strong>
                <strong className="mono">{money(selected.sale.total)}</strong>
              </div>
              <div className="summary-row">
                <span>{t('sales.paid')}</span>
                <span className="mono">{money(selected.sale.paid)}</span>
              </div>
              {selected.sale.change_due > 0 ? (
                <div className="summary-row">
                  <span>{t('pos.changeDue')}</span>
                  <span className="mono">{money(selected.sale.change_due)}</span>
                </div>
              ) : null}
            </div>
            <div>
              <p className="field-label">{t('pos.paymentMethod')}</p>
              <div className="row" style={{ marginTop: 6 }}>
                {selected.payments.map((payment) => (
                  <Badge key={payment.id} tone="neutral">
                    {methodLabel(t, payment.method)} · {money(payment.amount)}
                  </Badge>
                ))}
              </div>
            </div>
            {selected.sale.note ? <p className="small text-2">{selected.sale.note}</p> : null}
          </div>
        ) : null}
      </Dialog>
    </div>
  )
}
