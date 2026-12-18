import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import {
  AlertTriangle,
  ArrowRight,
  CreditCard,
  Receipt,
  ShoppingCart,
  TrendingUp,
  Wallet,
  Warehouse,
} from 'lucide-react-native'
import { Pressable, View } from 'react-native'
import { unwrap } from '@managie/api-client'
import {
  Badge,
  BarRow,
  Button,
  Card,
  EmptyState,
  InlineAlert,
  LoadingState,
  Page,
  Refresh,
  SectionTitle,
  Txt,
} from '@/components/ui'
import { api } from '@/lib/api'
import { errorMessage, methodLabel, startOfDayIso, startOfTodayIso } from '@/lib/format'
import { useI18n } from '@/state/i18n'
import { useSession } from '@/state/session'
import { useAppTheme } from '@/state/theme'

export default function HomeScreen() {
  const { t, money, qty, dateTime } = useI18n()
  const { business } = useSession()
  const { colors, spacing } = useAppTheme()
  const router = useRouter()
  const queryClient = useQueryClient()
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
  const billingQuery = useQuery({
    queryKey: ['billing', 'subscription'],
    queryFn: async () => unwrap(await api.GET('/v1/billing/subscription')),
  })
  const openSession = sessionQuery.data ?? null
  const billing = billingQuery.data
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
  const alerts = alertsQuery.data ?? []
  const sales = salesQuery.data ?? []
  const error = summaryQuery.error ?? ageingQuery.error ?? valuationQuery.error ?? alertsQuery.error
  const todayTotal = summary?.total_gross ?? 0
  const yesterdayTotal = yesterdayQuery.data?.total_gross ?? 0
  const delta = yesterdayTotal > 0 ? Math.round(((todayTotal - yesterdayTotal) / yesterdayTotal) * 100) : null
  const deltaLabel = delta === null ? null : `${delta > 0 ? '+' : ''}${delta} % ${t('home.vsYesterday')}`
  const drawerCash = openSession ? (zReportQuery.data?.expected_cash ?? 0) : 0
  const loading = summaryQuery.isLoading || ageingQuery.isLoading || valuationQuery.isLoading || alertsQuery.isLoading
  const refreshing = summaryQuery.isFetching || ageingQuery.isFetching || valuationQuery.isFetching || alertsQuery.isFetching || salesQuery.isFetching || sessionQuery.isFetching
  const maxTop = Math.max(...(summary?.top_products ?? []).map((item) => item.revenue_gross), 1)

  const kpi = (label: string, value: string, hint: string, icon: React.ReactNode) => (
    <View
      style={{
        flexBasis: '47%',
        flexGrow: 1,
        minWidth: 140,
        backgroundColor: colors.surface,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: colors.border,
        padding: spacing[4],
        gap: 6,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <Txt variant="tiny" weight="700">
          {label}
        </Txt>
        <View style={{ width: 30, height: 30, borderRadius: 10, backgroundColor: colors.infoBg, alignItems: 'center', justifyContent: 'center' }}>{icon}</View>
      </View>
      <Txt size={22} weight="700" numberOfLines={1}>
        {value}
      </Txt>
      <Txt variant="tiny" numberOfLines={1}>
        {hint}
      </Txt>
    </View>
  )

  return (
    <Page
      title={t('home.title')}
      subtitle={business ? `${business.name} · ${t('home.overline')}` : t('home.overline')}
      overline={t('app.name')}
      refreshControl={<Refresh refreshing={refreshing} onRefresh={() => void queryClient.invalidateQueries()} />}
    >
      {billing?.status === 'grace' ? <InlineAlert tone="warning">{t('billing.warnings.grace', { date: billing.grace_until ?? '' })}</InlineAlert> : null}
      {billing?.status === 'read_only' ? <InlineAlert tone="danger">{t('billing.warnings.read_only')}</InlineAlert> : null}
      {error ? <InlineAlert tone="danger">{errorMessage(t, error)}</InlineAlert> : null}
      {loading ? <LoadingState label={t('common.loading')} /> : null}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing[3] }}>
        {kpi(
          t('home.todaySales'),
          money(todayTotal),
          `${summary?.sales_count ?? 0} ${t('home.salesCount')}${deltaLabel ? ` · ${deltaLabel}` : ''}`,
          <TrendingUp size={16} color={colors.primary} />,
        )}
        {kpi(t('home.cashPosition'), money(drawerCash), openSession ? t('pos.registerOpen') : t('pos.registerClosed'), <Wallet size={16} color={colors.primary} />)}
        {kpi(t('home.creditOwed'), money(ageing?.total ?? 0), t('reports.ageing'), <CreditCard size={16} color={colors.primary} />)}
        {kpi(t('home.stockValue'), money(valuation?.total_value ?? 0), `${valuation?.product_count ?? 0} ${t('home.productsInStock')}`, <Warehouse size={16} color={colors.primary} />)}
        {kpi(t('home.lowStockAlerts'), String(alerts.length), t('home.viewAllAlerts', { count: alerts.length }), <AlertTriangle size={16} color={colors.primary} />)}
      </View>

      <Card>
        <SectionTitle
          title={t('home.recentSales')}
          action={
            <Button label={t('common.viewAll')} variant="secondary" size="sm" onPress={() => router.push('/sales')} />
          }
        />
        {salesQuery.isLoading ? (
          <LoadingState label={t('common.loading')} />
        ) : sales.length === 0 ? (
          <EmptyState icon={<Receipt size={22} color={colors.primary} />} title={t('sales.empty')} description={t('sales.emptyHint')} />
        ) : (
          <View style={{ gap: spacing[3] }}>
            {sales.map((detail) => (
              <Pressable
                key={detail.sale.id}
                accessibilityRole="button"
                onPress={() => router.push('/sales')}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 10,
                  paddingVertical: 10,
                  borderBottomWidth: 1,
                  borderBottomColor: colors.border,
                  opacity: pressed ? 0.7 : 1,
                })}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Txt size={14} weight="700" mono>
                    {detail.sale.ref_}
                  </Txt>
                  <Txt variant="tiny">{dateTime(detail.sale.at)}</Txt>
                </View>
                <Badge label={methodLabel(t, detail.sale.payment_method)} tone="neutral" />
                <Txt size={14} weight="700" mono>
                  {money(detail.sale.total)}
                </Txt>
              </Pressable>
            ))}
          </View>
        )}
      </Card>

      <View style={{ flexDirection: 'row', gap: spacing[3] }}>
        <View style={{ flex: 1 }}>
          <Button
            label={t('home.newSale')}
            icon={<ShoppingCart size={16} color={colors.onPrimary} />}
            onPress={() => router.push('/pos')}
            fullWidth
          />
        </View>
        <View style={{ flex: 1 }}>
          <Button
            label={t('home.quickActions')}
            variant="secondary"
            onPress={() => router.push('/more')}
            fullWidth
          />
        </View>
      </View>

      <View style={{ flexDirection: 'row', gap: spacing[3] }}>
        <Card style={{ flex: 1 }}>
          <SectionTitle title={t('home.bestSellers')} />
          {(summary?.top_products ?? []).length === 0 ? (
            <Txt variant="small">{t('reports.noData')}</Txt>
          ) : (
            (summary?.top_products ?? []).slice(0, 5).map((item) => (
              <BarRow
                key={item.name}
                label={item.name}
                value={money(item.revenue_gross)}
                ratio={item.revenue_gross / maxTop}
              />
            ))
          )}
        </Card>
        <Card style={{ flex: 1 }}>
          <SectionTitle title={t('home.toRestock')} />
          {alerts.length === 0 ? (
            <Txt variant="small">{t('home.noAlerts')}</Txt>
          ) : (
            alerts.slice(0, 5).map((alert) => (
              <View key={alert.product_id} style={{ gap: 4 }}>
                <Txt size={13} weight="700" numberOfLines={1}>
                  {alert.name}
                </Txt>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                  <Txt variant="tiny" numberOfLines={1} style={{ flex: 1 }}>
                    {qty(alert.quantity_milli, alert.unit)}
                  </Txt>
                  <Badge
                    label={alert.negative ? t('status.low') : t('status.watch')}
                    tone={alert.negative ? 'danger' : 'warning'}
                    icon={<AlertTriangle size={10} color={alert.negative ? colors.danger : colors.warning} />}
                  />
                </View>
              </View>
            ))
          )}
          <Pressable accessibilityRole="button" onPress={() => router.push('/alerts')} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4 }}>
            <ArrowRight size={14} color={colors.link} />
            <Txt size={12} weight="600" color={colors.link}>
              {t('home.viewAllAlerts', { count: alerts.length })}
            </Txt>
          </Pressable>
        </Card>
      </View>
    </Page>
  )
}
