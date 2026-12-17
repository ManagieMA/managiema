import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Bell, MessageCircle, PackagePlus } from 'lucide-react-native'
import { Linking, View } from 'react-native'
import { unwrap } from '@managie/api-client'
import { Badge, Button, Card, EmptyState, InlineAlert, LoadingState, Page, Txt } from '@/components/ui'
import { MovementDialog } from '@/components/MovementDialog'
import { api } from '@/lib/api'
import { errorMessage, qtyToInput, whatsappLink } from '@/lib/format'
import { useI18n } from '@/state/i18n'
import { useAppTheme } from '@/state/theme'

export default function AlertsScreen() {
  const { t, qty } = useI18n()
  const { colors, spacing } = useAppTheme()
  const [restockProduct, setRestockProduct] = useState<string | null>(null)

  const alertsQuery = useQuery({
    queryKey: ['stock', 'alerts'],
    queryFn: async () => unwrap(await api.GET('/v1/stock/alerts')),
  })
  const productsQuery = useQuery({
    queryKey: ['products'],
    queryFn: async () => unwrap(await api.GET('/v1/products')),
  })
  const suppliersQuery = useQuery({
    queryKey: ['suppliers'],
    queryFn: async () => unwrap(await api.GET('/v1/suppliers')),
  })

  const alerts = useMemo(() => alertsQuery.data ?? [], [alertsQuery.data])
  const products = useMemo(() => productsQuery.data ?? [], [productsQuery.data])
  const suppliers = useMemo(() => suppliersQuery.data ?? [], [suppliersQuery.data])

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
    <Page title={t('alerts.title')} subtitle={t('alerts.overline')} overline={t('nav.alerts')} back>
      {alertsQuery.error ? <InlineAlert tone="danger">{errorMessage(t, alertsQuery.error)}</InlineAlert> : null}
      {alertsQuery.isLoading ? <LoadingState label={t('common.loading')} /> : null}

      {!alertsQuery.isLoading && alerts.length === 0 ? (
        <Card>
          <EmptyState icon={<Bell size={22} color={colors.primary} />} title={t('alerts.noAlerts')} description={t('alerts.noAlertsHint')} />
        </Card>
      ) : null}

      <View style={{ gap: spacing[3] }}>
        {alerts.map((alert) => {
          const missing = Math.max(0, alert.min_stock_milli - alert.quantity_milli)
          return (
            <Card key={alert.product_id} style={{ gap: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Txt size={15} weight="700" numberOfLines={1}>
                    {alert.name}
                  </Txt>
                  <Txt variant="tiny" mono>
                    {alert.sku || '—'}
                  </Txt>
                </View>
                {alert.negative ? (
                  <Badge label={t('stock.negativeWarning').split('.')[0] ?? t('status.low')} tone="danger" />
                ) : (
                  <Badge label={t('status.low')} tone="warning" />
                )}
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                <View style={{ gap: 2 }}>
                  <Txt variant="tiny">{t('table.stock')}</Txt>
                  <Txt size={13} weight="700">
                    {qty(alert.quantity_milli, alert.unit)}
                  </Txt>
                </View>
                <View style={{ gap: 2 }}>
                  <Txt variant="tiny">{t('table.threshold')}</Txt>
                  <Txt size={13}>{qty(alert.min_stock_milli, alert.unit)}</Txt>
                </View>
                <View style={{ gap: 2, alignItems: 'flex-end' }}>
                  <Txt variant="tiny">{t('table.missing')}</Txt>
                  <Txt size={13} weight="700" color={colors.danger}>
                    {qty(missing, alert.unit)}
                  </Txt>
                </View>
              </View>
              <Button
                label={t('stock.movementIn')}
                variant="secondary"
                size="sm"
                icon={<PackagePlus size={15} color={colors.text} />}
                onPress={() => setRestockProduct(alert.product_id)}
              />
            </Card>
          )
        })}
      </View>

      {alerts.length > 0 ? (
        <Card>
          <Txt variant="heading">{t('alerts.orderOnWhatsApp')}</Txt>
          <Txt variant="small">{t('alerts.orderMessage', { items: '…' })}</Txt>
          <View style={{ gap: 10 }}>
            {bySupplier.map((group) => (
              <View key={group.supplierName} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.border }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Txt size={14} weight="700">
                    {group.supplierName}
                  </Txt>
                  <Txt variant="tiny" numberOfLines={2}>
                    {group.items.map((item) => `${item.name} ×${item.qty}`).join(', ')}
                  </Txt>
                </View>
                {group.supplierPhone ? (
                  <Button
                    label={t('alerts.orderOnWhatsApp')}
                    variant="secondary"
                    size="sm"
                    icon={<MessageCircle size={14} color={colors.text} />}
                    onPress={() => void Linking.openURL(whatsappLink(group.supplierPhone, orderText(group.items))).catch(() => undefined)}
                  />
                ) : (
                  <Txt variant="tiny">{t('alerts.missing')}</Txt>
                )}
              </View>
            ))}
          </View>
        </Card>
      ) : null}

      <MovementDialog
        visible={restockProduct !== null}
        productId={restockProduct ?? undefined}
        defaultKind="in"
        onClose={() => setRestockProduct(null)}
      />
    </Page>
  )
}
