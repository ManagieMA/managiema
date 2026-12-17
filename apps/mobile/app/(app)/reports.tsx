import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { View } from 'react-native'
import { unwrap } from '@managie/api-client'
import { BarRow, Badge, Card, Chips, EmptyState, InlineAlert, KeyValueRow, LoadingState, Page, Refresh, Txt } from '@/components/ui'
import { api } from '@/lib/api'
import { errorMessage, methodLabel, startOfDayIso } from '@/lib/format'
import { useI18n } from '@/state/i18n'
import { useAppTheme } from '@/state/theme'

type Period = 1 | 7 | 30

export default function ReportsScreen() {
  const { t, money, number } = useI18n()
  const { colors, spacing } = useAppTheme()
  const [period, setPeriod] = useState<Period>(1)
  const from = startOfDayIso(period - 1)

  const summaryQuery = useQuery({
    queryKey: ['reports', 'summary', from],
    queryFn: async () => unwrap(await api.GET('/v1/reports/summary', { params: { query: { from } } })),
  })
  const tvaQuery = useQuery({
    queryKey: ['reports', 'tva', from],
    queryFn: async () => unwrap(await api.GET('/v1/reports/tva', { params: { query: { from } } })),
  })
  const ageingQuery = useQuery({
    queryKey: ['reports', 'ageing'],
    queryFn: async () => unwrap(await api.GET('/v1/reports/ageing')),
  })
  const valuationQuery = useQuery({
    queryKey: ['reports', 'valuation'],
    queryFn: async () => unwrap(await api.GET('/v1/reports/valuation')),
  })

  const summary = summaryQuery.data
  const tva = tvaQuery.data
  const ageing = ageingQuery.data
  const valuation = valuationQuery.data

  const error = summaryQuery.error ?? tvaQuery.error ?? ageingQuery.error ?? valuationQuery.error
  const refreshing = summaryQuery.isFetching || tvaQuery.isFetching || ageingQuery.isFetching || valuationQuery.isFetching

  const maxDaily = useMemo(() => Math.max(...(summary?.daily ?? []).map((point) => point.total), 1), [summary])
  const maxMethod = useMemo(() => Math.max(...(summary?.by_method ?? []).map((item) => item.amount), 1), [summary])
  const averageBasket = summary && summary.sales_count > 0 ? Math.round(summary.total_gross / summary.sales_count) : 0

  return (
    <Page
      title={t('reports.title')}
      subtitle={t('reports.overline')}
      overline={t('nav.reports')}
      back
      refreshControl={<Refresh refreshing={refreshing} onRefresh={() => void Promise.all([summaryQuery.refetch(), tvaQuery.refetch(), ageingQuery.refetch(), valuationQuery.refetch()])} />}
    >
      {error ? <InlineAlert tone="danger">{errorMessage(t, error)}</InlineAlert> : null}

      <Chips
        options={[
          { value: '1', label: t('reports.periodToday') },
          { value: '7', label: t('reports.period7') },
          { value: '30', label: t('reports.period30') },
        ]}
        value={String(period)}
        onChange={(value) => setPeriod(Number(value) as Period)}
        fill
      />

      {summaryQuery.isLoading ? <LoadingState label={t('common.loading')} /> : null}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing[3] }}>
        <Card style={{ flexBasis: '47%', flexGrow: 1, minWidth: 140, gap: 4 }}>
          <Txt variant="tiny" weight="700">
            {t('reports.revenue')}
          </Txt>
          <Txt size={20} weight="700" mono>
            {money(summary?.total_gross ?? 0)}
          </Txt>
          <Txt variant="tiny">
            {summary?.sales_count ?? 0} {t('reports.salesCount')}
          </Txt>
        </Card>
        <Card style={{ flexBasis: '47%', flexGrow: 1, minWidth: 140, gap: 4 }}>
          <Txt variant="tiny" weight="700">
            {t('invoices.net')}
          </Txt>
          <Txt size={20} weight="700" mono>
            {money(summary?.total_net ?? 0)}
          </Txt>
        </Card>
        <Card style={{ flexBasis: '47%', flexGrow: 1, minWidth: 140, gap: 4 }}>
          <Txt variant="tiny" weight="700">
            {t('reports.vatCollected')}
          </Txt>
          <Txt size={20} weight="700" mono>
            {money(summary?.total_tax ?? 0)}
          </Txt>
        </Card>
        <Card style={{ flexBasis: '47%', flexGrow: 1, minWidth: 140, gap: 4 }}>
          <Txt variant="tiny" weight="700">
            {t('reports.averageBasket')}
          </Txt>
          <Txt size={20} weight="700" mono>
            {money(averageBasket)}
          </Txt>
        </Card>
      </View>

      <Card>
        <Txt variant="heading">{t('reports.daily')}</Txt>
        {summaryQuery.isLoading ? (
          <LoadingState label={t('common.loading')} />
        ) : (summary?.daily ?? []).length === 0 ? (
          <EmptyState title={t('reports.noData')} />
        ) : (
          <View style={{ gap: 8 }}>
            {(summary?.daily ?? []).slice(-14).map((point) => (
              <BarRow
                key={point.day}
                label={`${point.day.slice(8, 10)}/${point.day.slice(5, 7)}`}
                value={money(point.total)}
                ratio={point.total / maxDaily}
              />
            ))}
          </View>
        )}
      </Card>

      <Card>
        <Txt variant="heading">{t('reports.paymentMethods')}</Txt>
        {(summary?.by_method ?? []).length === 0 ? (
          <Txt variant="small">{t('reports.noData')}</Txt>
        ) : (
          <View style={{ gap: 8 }}>
            {(summary?.by_method ?? []).map((item) => (
              <BarRow
                key={item.method}
                label={`${methodLabel(t, item.method)} (${item.count})`}
                value={money(item.amount)}
                ratio={item.amount / maxMethod}
              />
            ))}
          </View>
        )}
      </Card>

      <Card>
        <Txt variant="heading">{t('reports.topProducts')}</Txt>
        {(summary?.top_products ?? []).length === 0 ? (
          <Txt variant="small">{t('reports.noData')}</Txt>
        ) : (
          <View style={{ gap: spacing[3] }}>
            {(summary?.top_products ?? []).slice(0, 10).map((item) => (
              <View key={item.name} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Txt size={14} weight="700" numberOfLines={1}>
                    {item.name}
                  </Txt>
                  <Txt variant="tiny">
                    {t('reports.quantitySold')}: {number(item.quantity_milli / 1000, 2)} · {t('reports.grossMargin')}: {money(item.margin)}
                  </Txt>
                </View>
                <Txt size={14} weight="700" mono>
                  {money(item.revenue_gross)}
                </Txt>
              </View>
            ))}
          </View>
        )}
      </Card>

      <Card>
        <Txt variant="heading">{t('reports.vatCollected')}</Txt>
        {tvaQuery.isLoading ? (
          <LoadingState label={t('common.loading')} />
        ) : (tva?.lines ?? []).length === 0 ? (
          <Txt variant="small">{t('reports.noData')}</Txt>
        ) : (
          <View style={{ gap: spacing[3] }}>
            {(tva?.lines ?? []).map((line) => (
              <View key={`${line.tax_rate_id}-${line.tax_bp}`} style={{ gap: 4, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                <Txt size={13} weight="700">
                  {line.tax_bp <= 0 ? t('invoices.notSubjectToTva') : `${line.tax_bp / 100} %`}
                </Txt>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <Txt variant="tiny">{t('reports.taxBase')}: {money(line.net)}</Txt>
                  <Txt variant="tiny">{t('pos.tva')}: {money(line.tax)}</Txt>
                  <Txt variant="tiny" weight="700">{money(line.gross)}</Txt>
                </View>
              </View>
            ))}
            <KeyValueRow label={t('pos.total')} value={`${money(tva?.total_net ?? 0)} · ${money(tva?.total_tax ?? 0)} · ${money(tva?.total_gross ?? 0)}`} strong />
          </View>
        )}
      </Card>

      <Card>
        <Txt variant="heading">{t('reports.valuation')}</Txt>
        {valuationQuery.isLoading ? (
          <LoadingState label={t('common.loading')} />
        ) : (
          <View style={{ gap: 6 }}>
            <KeyValueRow label={t('stock.stockValue')} value={money(valuation?.total_value ?? 0)} strong />
            <KeyValueRow label={t('stock.productsCount')} value={String(valuation?.product_count ?? 0)} />
            <KeyValueRow label={t('home.lowStockAlerts')} value={String(valuation?.low_stock_count ?? 0)} />
            <KeyValueRow label={t('stock.negativeWarning').split('.')[0] ?? t('status.low')} value={String(valuation?.negative_count ?? 0)} />
          </View>
        )}
      </Card>

      <Card>
        <Txt variant="heading">{t('reports.ageing')}</Txt>
        {ageingQuery.isLoading ? (
          <LoadingState label={t('common.loading')} />
        ) : (ageing?.customers ?? []).length === 0 ? (
          <Txt variant="small">{t('reports.noData')}</Txt>
        ) : (
          <View style={{ gap: spacing[3] }}>
            <View style={{ gap: 6, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: colors.border }}>
              <KeyValueRow label={t('reports.current')} value={money(ageing?.total_current ?? 0)} />
              <KeyValueRow label="1–30" value={money(ageing?.total_days_1_30 ?? 0)} />
              <KeyValueRow label="31–60" value={money(ageing?.total_days_31_60 ?? 0)} />
              <KeyValueRow label="61+" value={money(ageing?.total_days_61_plus ?? 0)} />
              <KeyValueRow label={t('pos.total')} value={money(ageing?.total ?? 0)} strong />
            </View>
            {(ageing?.customers ?? []).map((row) => (
              <View key={row.customer_id ?? row.customer_name ?? 'unknown'} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                  <Txt size={13} weight="700" numberOfLines={1} style={{ flexShrink: 1 }}>
                    {row.customer_name ?? '—'}
                  </Txt>
                  {row.days_61_plus > 0 ? <Badge label={t('customers.overdue')} tone="danger" /> : null}
                </View>
                <Txt size={13} weight="700" mono>
                  {money(row.total)}
                </Txt>
              </View>
            ))}
          </View>
        )}
      </Card>
    </Page>
  )
}
