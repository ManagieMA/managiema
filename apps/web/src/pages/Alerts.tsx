import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Bell, MessageCircle, PackagePlus } from 'lucide-react'
import { unwrap } from '@managie/api-client'
import { Badge, Button, Card, EmptyState, InlineAlert, PageHeader, SectionHeader, Skeleton } from '@managie/ui-web'
import { api } from '@/lib/api'
import { errorMessage, qtyToInput, whatsappLink } from '@/lib/format'
import { useI18n } from '@/lib/i18n'
import { MovementDialog } from './Stock'

export function AlertsPage() {
  const { t, qty } = useI18n()
  const [restockProduct, setRestockProduct] = useState<string | null>(null)

  const alertsQuery = useQuery({ queryKey: ['stock', 'alerts'], queryFn: async () => unwrap(await api.GET('/v1/stock/alerts')) })
  const productsQuery = useQuery({ queryKey: ['products'], queryFn: async () => unwrap(await api.GET('/v1/products')) })
  const suppliersQuery = useQuery({ queryKey: ['suppliers'], queryFn: async () => unwrap(await api.GET('/v1/suppliers')) })

  const alerts = alertsQuery.data ?? []
  const products = productsQuery.data ?? []
  const suppliers = suppliersQuery.data ?? []

  const bySupplier = useMemo(() => {
    const groups = new Map<string, { supplierPhone: string | null; supplierName: string; items: { name: string; qty: string }[] }>()
    for (const alert of alerts) {
      const product = products.find((item) => item.id === alert.product_id)
      const supplier = suppliers.find((item) => item.id === product?.supplier_id)
      const key = supplier?.id ?? 'none'
      const existing = groups.get(key) ?? { supplierPhone: supplier?.phone ?? null, supplierName: supplier?.name ?? t('documents.none'), items: [] }
      const missing = Math.max(0, alert.min_stock_milli + alert.reorder_qty_milli - alert.quantity_milli)
      existing.items.push({ name: alert.name, qty: qtyToInput(missing > 0 ? missing : alert.reorder_qty_milli || alert.min_stock_milli) })
      groups.set(key, existing)
    }
    return [...groups.values()]
  }, [alerts, products, suppliers, t])

  const orderText = (items: { name: string; qty: string }[]) =>
    t('alerts.orderMessage', { items: items.map((item) => `${item.name} x${item.qty}`).join(', ') })

  return (
    <div className="page">
      <PageHeader title={t('alerts.title')} description={t('alerts.overline')} />
      {alertsQuery.error ? <InlineAlert tone="danger">{errorMessage(t, alertsQuery.error)}</InlineAlert> : null}

      <Card className="card-flush">
        <div className="card-pad">
          <SectionHeader title={t('alerts.lowStock')} />
        </div>
        <div className="table-wrap">
          {alertsQuery.isLoading ? (
            <div className="card-pad stack">
              <Skeleton />
              <Skeleton />
            </div>
          ) : alerts.length === 0 ? (
            <EmptyState arch icon={<Bell className="icon" aria-hidden="true" />} title={t('alerts.noAlerts')} description={t('alerts.noAlertsHint')} />
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>{t('table.product')}</th>
                  <th className="right">{t('table.stock')}</th>
                  <th className="right">{t('table.threshold')}</th>
                  <th className="right">{t('table.missing')}</th>
                  <th>{t('table.state')}</th>
                  <th>
                    <span className="sr-only">{t('common.actions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {alerts.map((alert) => {
                  const missing = Math.max(0, alert.min_stock_milli - alert.quantity_milli)
                  return (
                    <tr key={alert.product_id}>
                      <td>
                        <strong>{alert.name}</strong>
                        <div className="small muted mono">{alert.sku || '—'}</div>
                      </td>
                      <td className="numeric">{qty(alert.quantity_milli, alert.unit)}</td>
                      <td className="numeric">{qty(alert.min_stock_milli, alert.unit)}</td>
                      <td className="numeric">{qty(missing, alert.unit)}</td>
                      <td>
                        {alert.negative ? (
                          <Badge tone="danger">{t('stock.negativeWarning').split('.')[0]}</Badge>
                        ) : (
                          <Badge tone="warning">{t('status.low')}</Badge>
                        )}
                      </td>
                      <td>
                        <div className="table-actions">
                          <Button variant="secondary" size="sm" icon={<PackagePlus className="icon" aria-hidden="true" />} onClick={() => setRestockProduct(alert.product_id)}>
                            {t('stock.movementIn')}
                          </Button>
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

      {alerts.length > 0 ? (
        <Card>
          <SectionHeader title={t('alerts.orderOnWhatsApp')} description={t('alerts.orderMessage', { items: '…' })} />
          <div className="stack" style={{ marginTop: 14 }}>
            {bySupplier.map((group) => (
              <div key={group.supplierName} className="row-between" style={{ padding: '10px 0', borderBottom: '1px solid var(--m-border)' }}>
                <div className="grow">
                  <strong>{group.supplierName}</strong>
                  <div className="small muted">{group.items.map((item) => `${item.name} ×${item.qty}`).join(', ')}</div>
                </div>
                {group.supplierPhone ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={<MessageCircle className="icon" aria-hidden="true" />}
                    onClick={() => window.open(whatsappLink(group.supplierPhone, orderText(group.items)), '_blank', 'noopener,noreferrer')}
                  >
                    {t('alerts.orderOnWhatsApp')}
                  </Button>
                ) : (
                  <span className="small muted">{t('alerts.missing')}: {t('table.phone')}</span>
                )}
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      <MovementDialog open={restockProduct !== null} productId={restockProduct ?? undefined} defaultKind="in" onClose={() => setRestockProduct(null)} />
    </div>
  )
}
