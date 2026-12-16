import { Download } from 'lucide-react-native'
import type { ReactNode } from 'react'
import { useMemo, useState } from 'react'
import { Text, View } from 'react-native'
import {
  casablancaDateKey,
  centimes,
  computeDocument,
  formatCasablancaDateTime,
  invoiceRemaining,
  sumCentimes,
  toCsv,
} from '@managie/domain'
import { formatMoney, formatQuantity } from '@managie/i18n'
import {
  Button,
  Card,
  ChoiceGroup,
  DataTable,
  KpiCard,
  PageHeader,
  ProgressBar,
  Screen,
  SectionTitle,
  StatusBadge,
  type Column,
} from '@managie/ui'
import { downloadTextFile } from '../lib/export'
import { goBack } from '../lib/navigation'
import { useLocale } from '../state/locale'
import {
  customerBalance,
  customerInvoices,
  effectiveTaxBasisPoints,
  expectedCash,
  invoiceStatus,
  stockMap,
  useWorkspace,
} from '../state/workspace'

type Period = 'today' | '7' | '30'

function shiftDateKey(dateKey: string, days: number): string {
  const date = new Date(`${dateKey}T12:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

export function ReportsScreen(): ReactNode {
  const { t, locale } = useLocale()
  const { data, isDemo } = useWorkspace()
  const [period, setPeriod] = useState<Period>('30')
  const todayKey = isDemo
    ? casablancaDateKey(new Date().toISOString())
    : casablancaDateKey(new Date().toISOString())
  const startKey =
    period === 'today'
      ? todayKey
      : period === '7'
        ? shiftDateKey(todayKey, -6)
        : shiftDateKey(todayKey, -29)
  const periodSales = useMemo(
    () =>
      data.sales.filter((sale) => {
        const key = casablancaDateKey(sale.at)
        return key >= startKey && key <= todayKey
      }),
    [data.sales, startKey, todayKey],
  )
  const revenue = sumCentimes(periodSales.map((sale) => sale.total))
  const cost = periodSales.reduce((sum, sale) => {
    for (const line of sale.lines) {
      const product = data.products.find((item) => item.id === line.productId)
      if (product !== undefined) {
        sum += Math.round((Number(product.purchasePrice) * line.quantityMilli) / 1000)
      }
    }
    return sum
  }, 0)
  const margin = centimes(Number(revenue) - cost)
  const averageBasket =
    periodSales.length === 0
      ? centimes(0)
      : centimes(Math.round(Number(revenue) / periodSales.length))
  const sevenDays = Array.from({ length: 7 }, (_, index) => {
    const key = shiftDateKey(todayKey, index - 6)
    const total = periodSales
      .filter((sale) => casablancaDateKey(sale.at) === key)
      .reduce((sum, sale) => sum + Number(sale.total), 0)
    return { key, total }
  })
  const maxDay = Math.max(...sevenDays.map((day) => day.total), 1)

  const productStats = new Map<string, { quantityMilli: number; revenue: number }>()
  for (const sale of periodSales) {
    for (const line of sale.lines) {
      const current = productStats.get(line.productId) ?? { quantityMilli: 0, revenue: 0 }
      current.quantityMilli += line.quantityMilli
      current.revenue += Math.round((Number(line.unitPrice) * line.quantityMilli) / 1000)
      productStats.set(line.productId, current)
    }
  }
  const productRows = [...productStats.entries()]
    .flatMap(([productId, stats]) => {
      const product = data.products.find((item) => item.id === productId)
      if (product === undefined) return []
      return [
        {
          product,
          quantityMilli: stats.quantityMilli,
          revenue: centimes(stats.revenue),
        },
      ]
    })
    .sort((a, b) => Number(b.revenue) - Number(a.revenue))
  const topProducts = productRows.slice(0, 5)
  const maxProductRevenue = Math.max(...topProducts.map((row) => Number(row.revenue)), 1)

  const categoryStats = new Map<string, number>()
  for (const row of productRows) {
    categoryStats.set(
      row.product.categoryId,
      (categoryStats.get(row.product.categoryId) ?? 0) + Number(row.revenue),
    )
  }
  const categoryRows = [...categoryStats.entries()].map(([categoryId, total]) => ({
    category: data.categories.find((category) => category.id === categoryId)?.nameFr ?? categoryId,
    total: centimes(total),
  }))

  const cashierStats = new Map<string, { count: number; total: number }>()
  for (const sale of periodSales) {
    const current = cashierStats.get(sale.cashier) ?? { count: 0, total: 0 }
    current.count += 1
    current.total += Number(sale.total)
    cashierStats.set(sale.cashier, current)
  }
  const cashierRows = [...cashierStats.entries()].map(([cashier, stats]) => ({
    cashier,
    count: stats.count,
    total: centimes(stats.total),
  }))

  const vatStats = new Map<number, { net: number; tax: number; gross: number }>()
  for (const sale of periodSales) {
    const computed = computeDocument(
      sale.lines.map((line, index) => ({
        id: `${sale.id}-${index}`,
        unitPrice: line.unitPrice,
        quantityMilli: line.quantityMilli,
        taxRateBasisPoints: effectiveTaxBasisPoints(data, line.taxRateId),
        taxMode: line.taxMode,
      })),
    )
    for (const line of computed.lines) {
      const current = vatStats.get(line.taxRateBasisPoints) ?? { net: 0, tax: 0, gross: 0 }
      current.net += Number(line.net)
      current.tax += Number(line.tax)
      current.gross += Number(line.gross)
      vatStats.set(line.taxRateBasisPoints, current)
    }
  }
  const vatRows = [...vatStats.entries()]
    .map(([rateBasisPoints, stats]) => ({
      rateBasisPoints,
      net: centimes(stats.net),
      tax: centimes(stats.tax),
      gross: centimes(stats.gross),
    }))
    .sort((a, b) => b.rateBasisPoints - a.rateBasisPoints)

  const stocks = stockMap(data)
  const stockValue = sumCentimes([...stocks.values()].map((stock) => stock.value))
  const slowMovers = data.products
    .filter((product) => !productStats.has(product.id))
    .slice(0, 5)
    .map((product) => ({
      product,
      stock: stocks.get(product.id)?.quantityMilli ?? 0,
      value: stocks.get(product.id)?.value ?? centimes(0),
    }))

  const todayKeyForAging = todayKey
  const ageingRows = data.customers
    .map((customer) => {
      const invoices = customerInvoices(data, customer.id)
      const overdue = sumCentimes(
        invoices
          .filter(
            (invoice) =>
              invoiceRemaining(invoice) > 0 && invoiceStatus(invoice, todayKeyForAging) === 'late',
          )
          .map((invoice) => centimes(Math.max(0, Number(invoiceRemaining(invoice))))),
      )
      const current = sumCentimes(
        invoices
          .filter(
            (invoice) =>
              invoiceRemaining(invoice) > 0 && invoiceStatus(invoice, todayKeyForAging) !== 'late',
          )
          .map((invoice) => centimes(Math.max(0, Number(invoiceRemaining(invoice))))),
      )
      return {
        id: customer.id,
        name: customer.name,
        overdue,
        current,
        total: customerBalance(data, customer.id),
      }
    })
    .filter((row) => Number(row.total) > 0)
  const totalOverdue = sumCentimes(ageingRows.map((row) => row.overdue))
  const totalCurrent = sumCentimes(ageingRows.map((row) => row.current))

  const productColumns: Column<(typeof productRows)[number]>[] = [
    {
      key: 'product',
      title: t('table.product'),
      flex: 2,
      render: (row) => row.product.nameFr,
    },
    {
      key: 'qty',
      title: t('reports.quantitySold'),
      flex: 1.2,
      render: (row) => formatQuantity(locale, row.quantityMilli, row.product.unit),
    },
    {
      key: 'revenue',
      title: t('reports.revenue'),
      flex: 1,
      nowrap: true,
      render: (row) => formatMoney(locale, row.revenue),
    },
  ]
  const vatColumns: Column<(typeof vatRows)[number]>[] = [
    {
      key: 'rate',
      title: t('reports.rate'),
      flex: 1,
      render: (row) => `${row.rateBasisPoints / 100} %`,
    },
    {
      key: 'net',
      title: t('invoices.net'),
      flex: 1,
      nowrap: true,
      render: (row) => formatMoney(locale, row.net),
    },
    {
      key: 'tax',
      title: t('invoices.tax'),
      flex: 1,
      nowrap: true,
      render: (row) => formatMoney(locale, row.tax),
    },
    {
      key: 'gross',
      title: t('invoices.gross'),
      flex: 1,
      nowrap: true,
      render: (row) => formatMoney(locale, row.gross),
    },
  ]
  const ageingColumns: Column<(typeof ageingRows)[number]>[] = [
    { key: 'name', title: t('customers.name'), flex: 1.6, render: (row) => row.name },
    {
      key: 'overdue',
      title: t('reports.overdue'),
      flex: 1,
      nowrap: true,
      render: (row) => formatMoney(locale, row.overdue),
    },
    {
      key: 'current',
      title: t('reports.current'),
      flex: 1,
      nowrap: true,
      render: (row) => formatMoney(locale, row.current),
    },
    {
      key: 'total',
      title: t('sales.remaining'),
      flex: 1,
      nowrap: true,
      render: (row) => formatMoney(locale, row.total),
    },
  ]
  const cashColumns: Column<(typeof data.cashSessions)[number]>[] = [
    {
      key: 'opened',
      title: t('sales.date'),
      flex: 1.4,
      render: (row) => formatCasablancaDateTime(row.openedAt),
    },
    {
      key: 'status',
      title: t('table.status'),
      flex: 1,
      render: (row) => (
        <StatusBadge
          label={t(row.status === 'open' ? 'status.open' : 'status.closed')}
          tone={row.status === 'open' ? 'info' : 'success'}
        />
      ),
    },
    {
      key: 'expected',
      title: t('pos.expectedCash'),
      flex: 1,
      nowrap: true,
      render: (row) => formatMoney(locale, row.expectedCash ?? expectedCash(row)),
    },
    {
      key: 'difference',
      title: t('pos.difference'),
      flex: 1,
      nowrap: true,
      render: (row) => (row.difference === undefined ? '—' : formatMoney(locale, row.difference)),
    },
  ]

  const exportCsv = (): void => {
    const csvRows: string[][] = [
      ['date', 'reference', 'client', 'caissier', 'mode', 'total_ttc', 'total_ht', 'tva'],
      ...periodSales.map((sale) => {
        const computed = computeDocument(
          sale.lines.map((line, index) => ({
            id: `${sale.id}-${index}`,
            unitPrice: line.unitPrice,
            quantityMilli: line.quantityMilli,
            taxRateBasisPoints: effectiveTaxBasisPoints(data, line.taxRateId),
            taxMode: line.taxMode,
          })),
        )
        const client =
          data.customers.find((customer) => customer.id === sale.customerId)?.name ?? 'Comptoir'
        return [
          sale.at,
          sale.ref,
          client,
          sale.cashier,
          sale.paymentMethod,
          String(Number(sale.total) / 100),
          String(Number(computed.totalNet) / 100),
          String(Number(computed.totalTax) / 100),
        ]
      }),
    ]
    void downloadTextFile('rapport-comptable-managie.csv', toCsv(csvRows), 'text/csv;charset=utf-8')
  }

  return (
    <Screen>
      <PageHeader
        title={t('reports.title')}
        overline={t('reports.overline')}
        onBack={goBack}
        action={
          <Button
            label={t('reports.exportCsv')}
            variant="secondary"
            icon={<Download size={16} color="#0E1330" />}
            onPress={exportCsv}
          />
        }
      />
      <ChoiceGroup
        value={period}
        options={['today', '7', '30']}
        onChange={setPeriod}
        labelFor={(value) =>
          value === 'today'
            ? t('reports.periodToday')
            : value === '7'
              ? t('reports.period7')
              : t('reports.period30')
        }
      />
      <View className="flex-row flex-wrap gap-3">
        <KpiCard
          label={t('reports.revenue')}
          value={formatMoney(locale, revenue)}
          icon={<Download size={18} color="#3A3FE4" />}
        />
        <KpiCard label={t('reports.salesCount')} value={String(periodSales.length)} />
        <KpiCard label={t('reports.averageBasket')} value={formatMoney(locale, averageBasket)} />
        <KpiCard
          label={t('reports.margin')}
          value={formatMoney(locale, margin)}
          tone={Number(margin) >= 0 ? 'positive' : 'warning'}
        />
      </View>

      <Card>
        <SectionTitle title={t('reports.salesByPeriod')} />
        <View className="h-32 flex-row items-end gap-2">
          {sevenDays.map((day) => {
            const height = Math.max(4, Math.round((day.total / maxDay) * 100))
            return (
              <View key={day.key} className="flex-1 items-center justify-end gap-1">
                <Text className="text-[10px] font-semibold text-text2 dark:text-textOnDark2">
                  {Math.round(day.total / 100)}
                </Text>
                <View
                  style={{ height: `${height}%` }}
                  className="w-full max-w-8 rounded-t-control bg-blue-500"
                />
                <Text className="text-[10px] text-textMuted dark:text-textOnDark2">
                  {day.key.slice(8, 10)}/{day.key.slice(5, 7)}
                </Text>
              </View>
            )
          })}
        </View>
      </Card>

      <View className="flex-row flex-wrap gap-4">
        <Card className="min-w-[280px] flex-1">
          <SectionTitle title={t('reports.bestSellers')} />
          <View className="gap-3">
            {topProducts.length === 0 ? (
              <Text className="text-sm text-text2 dark:text-textOnDark2">
                {t('reports.noData')}
              </Text>
            ) : (
              topProducts.map((row) => (
                <ProgressBar
                  key={row.product.id}
                  label={row.product.nameFr}
                  trailing={formatMoney(locale, row.revenue)}
                  value={(Number(row.revenue) / maxProductRevenue) * 100}
                />
              ))
            )}
          </View>
        </Card>
        <Card className="min-w-[280px] flex-1">
          <SectionTitle title={t('reports.byCategory')} />
          {categoryRows.length === 0 ? (
            <Text className="text-sm text-text2 dark:text-textOnDark2">{t('reports.noData')}</Text>
          ) : (
            <View className="gap-2">
              {categoryRows.map((row) => (
                <View key={row.category} className="flex-row justify-between">
                  <Text className="text-sm text-ink dark:text-textOnDark">{row.category}</Text>
                  <Text className="text-sm font-semibold text-ink dark:text-textOnDark">
                    {formatMoney(locale, row.total)}
                  </Text>
                </View>
              ))}
            </View>
          )}
          <View className="mt-4 border-t border-line pt-3 dark:border-lineDark">
            <SectionTitle title={t('reports.byCashier')} />
            {cashierRows.length === 0 ? (
              <Text className="text-sm text-text2 dark:text-textOnDark2">
                {t('reports.noData')}
              </Text>
            ) : (
              cashierRows.map((row) => (
                <View key={row.cashier} className="flex-row justify-between py-1">
                  <Text className="text-sm text-ink dark:text-textOnDark">
                    {row.cashier} · {row.count}
                  </Text>
                  <Text className="text-sm font-semibold text-ink dark:text-textOnDark">
                    {formatMoney(locale, row.total)}
                  </Text>
                </View>
              ))
            )}
          </View>
        </Card>
      </View>

      <Card>
        <SectionTitle title={t('reports.byProduct')} />
        <DataTable
          columns={productColumns}
          rows={productRows}
          keyOf={(row) => row.product.id}
          emptyTitle={t('reports.noData')}
          emptyMessage={t('alerts.noAlertsHint')}
        />
      </Card>

      <Card>
        <SectionTitle title={t('reports.vatCollected')} />
        <DataTable
          columns={vatColumns}
          rows={vatRows}
          keyOf={(row) => String(row.rateBasisPoints)}
          emptyTitle={t('reports.noData')}
          emptyMessage={t('alerts.noAlertsHint')}
        />
      </Card>

      <View className="flex-row flex-wrap gap-4">
        <Card className="min-w-[280px] flex-1">
          <SectionTitle title={t('reports.stockValuation')} />
          <Text className="text-2xl font-bold text-ink dark:text-textOnDark">
            {formatMoney(locale, stockValue)}
          </Text>
          <Text className="mt-1 text-sm text-text2 dark:text-textOnDark2">
            {formatQuantity(
              locale,
              [...stocks.values()].reduce((sum, stock) => sum + stock.quantityMilli, 0),
              'piece',
            )}
          </Text>
        </Card>
        <Card className="min-w-[280px] flex-1">
          <SectionTitle title={t('reports.slowMovers')} />
          {slowMovers.length === 0 ? (
            <Text className="text-sm text-text2 dark:text-textOnDark2">{t('reports.noData')}</Text>
          ) : (
            slowMovers.map((row) => (
              <View
                key={row.product.id}
                className="flex-row justify-between border-t border-line py-2 first:border-t-0 dark:border-lineDark"
              >
                <Text className="flex-1 text-sm text-ink dark:text-textOnDark">
                  {row.product.nameFr}
                </Text>
                <Text className="text-xs text-text2 dark:text-textOnDark2">
                  {formatQuantity(locale, row.stock, row.product.unit)} ·{' '}
                  {formatMoney(locale, row.value)}
                </Text>
              </View>
            ))
          )}
        </Card>
      </View>

      <Card>
        <SectionTitle
          title={t('reports.ageing')}
          hint={`${t('reports.overdue')}: ${formatMoney(locale, totalOverdue)} · ${t('reports.current')}: ${formatMoney(locale, totalCurrent)}`}
        />
        <DataTable
          columns={ageingColumns}
          rows={ageingRows}
          keyOf={(row) => row.id}
          emptyTitle={t('reports.noData')}
          emptyMessage={t('alerts.noAlertsHint')}
        />
      </Card>

      <Card>
        <SectionTitle title={t('reports.cashClosings')} />
        <DataTable
          columns={cashColumns}
          rows={data.cashSessions}
          keyOf={(row) => row.id}
          emptyTitle={t('reports.noData')}
          emptyMessage={t('alerts.noAlertsHint')}
        />
      </Card>
    </Screen>
  )
}
