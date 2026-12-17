import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Eye, Receipt, Search } from 'lucide-react-native'
import { Pressable, View } from 'react-native'
import { unwrap, type Schemas } from '@managie/api-client'
import {
  Badge,
  Button,
  Card,
  Dialog,
  EmptyState,
  InlineAlert,
  KeyValueRow,
  LoadingState,
  Page,
  TextField,
  Txt,
} from '@/components/ui'
import { api } from '@/lib/api'
import { errorMessage, methodLabel } from '@/lib/format'
import { useI18n } from '@/state/i18n'
import { useAppTheme } from '@/state/theme'

type SaleDetail = Schemas['SaleDetail']

export default function SalesScreen() {
  const { t, money, qty, dateTime } = useI18n()
  const { colors, spacing } = useAppTheme()
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const salesQuery = useQuery({
    queryKey: ['sales'],
    queryFn: async () => unwrap(await api.GET('/v1/sales', { params: { query: { limit: 200 } } })),
  })
  const customersQuery = useQuery({
    queryKey: ['customers'],
    queryFn: async () => unwrap(await api.GET('/v1/customers')),
  })
  const sales = useMemo<SaleDetail[]>(() => salesQuery.data ?? [], [salesQuery.data])
  const customers = useMemo(() => customersQuery.data ?? [], [customersQuery.data])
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

  return (
    <Page title={t('sales.title')} subtitle={t('sales.overline')} overline={t('nav.sales')}>
      {salesQuery.error ? <InlineAlert tone="danger">{errorMessage(t, salesQuery.error)}</InlineAlert> : null}

      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Search size={16} color={colors.textMuted} />
          <View style={{ flex: 1 }}>
            <TextField
              value={search}
              onChangeText={setSearch}
              placeholder={t('sales.search')}
              autoCapitalize="none"
              autoCorrect={false}
              style={{ minHeight: 42, paddingVertical: 8 }}
            />
          </View>
        </View>
      </Card>

      {salesQuery.isLoading ? <LoadingState label={t('common.loading')} /> : null}
      {!salesQuery.isLoading && filtered.length === 0 ? (
        <Card>
          <EmptyState icon={<Receipt size={22} color={colors.primary} />} title={t('sales.empty')} description={t('sales.emptyHint')} />
        </Card>
      ) : null}

      <View style={{ gap: spacing[3] }}>
        {filtered.map((detail) => {
          const customer = detail.sale.customer_id ? customerMap.get(detail.sale.customer_id) : null
          return (
            <Pressable key={detail.sale.id} accessibilityRole="button" accessibilityLabel={`${detail.sale.ref_} ${money(detail.sale.total)}`} onPress={() => setSelectedId(detail.sale.id)}>
              {({ pressed }) => (
                <Card style={{ gap: 8, opacity: pressed ? 0.75 : 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Txt size={14} weight="700" mono>
                        {detail.sale.ref_}
                      </Txt>
                      <Txt variant="tiny" numberOfLines={1}>
                        {dateTime(detail.sale.at)} · {customer?.name ?? t('pos.walkIn')}
                      </Txt>
                      {detail.invoice_number ? (
                        <Txt variant="tiny" mono>
                          {detail.invoice_number}
                        </Txt>
                      ) : null}
                    </View>
                    <View style={{ alignItems: 'flex-end', gap: 4 }}>
                      <Txt size={15} weight="700" mono>
                        {money(detail.sale.total)}
                      </Txt>
                      <Badge label={methodLabel(t, detail.sale.payment_method)} tone="neutral" />
                    </View>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <Txt variant="tiny">
                      {t('sales.paid')}: {money(detail.sale.paid)}
                      {detail.sale.change_due > 0 ? ` · ${t('pos.changeDue')}: ${money(detail.sale.change_due)}` : ''}
                    </Txt>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      <Eye size={14} color={colors.link} />
                      <Txt size={12} weight="600" color={colors.link}>
                        {t('sales.viewReceipt')}
                      </Txt>
                    </View>
                  </View>
                </Card>
              )}
            </Pressable>
          )
        })}
      </View>

      <Dialog
        visible={selected !== null}
        title={selected ? `${t('sales.receipt')} · ${selected.sale.ref_}` : t('sales.receipt')}
        description={selected ? dateTime(selected.sale.at) : undefined}
        onClose={() => setSelectedId(null)}
        footer={<Button label={t('common.close')} onPress={() => setSelectedId(null)} />}
      >
        {selected ? (
          <View style={{ gap: spacing[3] }}>
            {selected.invoice_number ? (
              <View style={{ flexDirection: 'row' }}>
                <Badge label={selected.invoice_number} tone="info" />
              </View>
            ) : null}
            <View style={{ gap: spacing[2] }}>
              {selected.lines.map((line) => (
                <View key={line.id} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Txt size={13} weight="700">
                      {line.name}
                    </Txt>
                    <Txt variant="tiny">
                      {qty(line.quantity_milli, 'piece')} × {money(line.unit_price)}
                    </Txt>
                  </View>
                  <Txt size={13} weight="700" mono>
                    {money(line.gross)}
                  </Txt>
                </View>
              ))}
            </View>
            <View style={{ gap: 4, padding: spacing[3], borderRadius: 14, backgroundColor: colors.surfaceAlt }}>
              <KeyValueRow label={t('pos.subtotal')} value={money(selected.sale.subtotal)} />
              <KeyValueRow label={t('pos.tva')} value={money(selected.sale.tax)} />
              <KeyValueRow label={t('pos.total')} value={money(selected.sale.total)} strong />
              <KeyValueRow label={t('sales.paid')} value={money(selected.sale.paid)} />
              {selected.sale.change_due > 0 ? <KeyValueRow label={t('pos.changeDue')} value={money(selected.sale.change_due)} /> : null}
            </View>
            <View style={{ gap: 6 }}>
              <Txt variant="label">{t('pos.paymentMethod')}</Txt>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {selected.payments.map((payment) => (
                  <Badge key={payment.id} label={`${methodLabel(t, payment.method)} · ${money(payment.amount)}`} tone="neutral" />
                ))}
              </View>
            </View>
            {selected.sale.note ? <Txt variant="small">{selected.sale.note}</Txt> : null}
          </View>
        ) : null}
      </Dialog>
    </Page>
  )
}
