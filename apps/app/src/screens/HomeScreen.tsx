import { router } from 'expo-router'
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CircleDollarSign,
  Package,
  Plus,
  Receipt,
  ShoppingCart,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react-native'
import type { ReactNode } from 'react'
import { Pressable, Text, View } from 'react-native'
import { casablancaDateKey, centimes, formatCasablancaDateTime, sumCentimes } from '@managie/domain'
import { formatMessage, formatMoney, formatQuantity, type TranslationKey } from '@managie/i18n'
import {
  Card,
  DataTable,
  KpiCard,
  ListRow,
  PageHeader,
  ProgressBar,
  Screen,
  SectionTitle,
  StatusBadge,
  type Column,
} from '@managie/ui'
import { useThemeColors } from '../lib/theme'
import { useLocale } from '../state/locale'
import {
  bestSellers,
  currentNow,
  customerBalance,
  expectedCash,
  expiringProducts,
  lowStockProducts,
  openCashSession,
  productStock,
  salesOnDate,
  useWorkspace,
  type AppSale,
} from '../state/workspace'

function shiftDate(dateKey: string, days: number): string {
  const date = new Date(`${dateKey}T12:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return casablancaDateKey(date.toISOString())
}

export function HomeScreen(): ReactNode {
  const { t, locale } = useLocale()
  const colors = useThemeColors()
  const { data, isDemo } = useWorkspace()
  const now = currentNow(data, isDemo)
  const todayKey = casablancaDateKey(now)
  const yesterdayKey = shiftDate(todayKey, -1)
  const todaySales = salesOnDate(data, todayKey)
  const yesterdaySales = salesOnDate(data, yesterdayKey)
  const todayTotal = sumCentimes(todaySales.map((sale) => sale.total))
  const yesterdayTotal = sumCentimes(yesterdaySales.map((sale) => sale.total))
  const delta =
    Number(yesterdayTotal) === 0
      ? undefined
      : Math.round(((Number(todayTotal) - Number(yesterdayTotal)) / Number(yesterdayTotal)) * 100)
  const stocks = new Map(
    data.products.map((product) => [product.id, productStock(data, product.id)]),
  )
  const stockValue = sumCentimes([...stocks.values()].map((stock) => stock.value))
  const unitsMilli = [...stocks.values()].reduce((sum, stock) => sum + stock.quantityMilli, 0)
  const lowStock = lowStockProducts(data)
  const expiring = expiringProducts(data, now)
  const session = openCashSession(data)
  const creditOwed = sumCentimes(
    data.customers.map((customer) => customerBalance(data, customer.id)),
  )
  const best = bestSellers(data, 3)
  const recentSales = [...data.sales].sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 4)
  const recentMovements = [...data.movements].sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 4)
  const topQty = best[0]?.quantityMilli ?? 1

  const quickActions: readonly {
    readonly label: TranslationKey
    readonly href: string
    readonly icon: ReactNode
  }[] = [
    { label: 'home.newSale', href: '/pos', icon: <ShoppingCart size={18} color={colors.brand} /> },
    {
      label: 'home.newProduct',
      href: '/stock/products?new=1',
      icon: <Plus size={18} color={colors.brand} />,
    },
    {
      label: 'home.collectPayment',
      href: '/sales/customers?collect=1',
      icon: <Wallet size={18} color={colors.brand} />,
    },
    {
      label: 'home.orderSupplier',
      href: '/stock/alerts',
      icon: <Package size={18} color={colors.brand} />,
    },
  ]

  const saleColumns: Column<AppSale>[] = [
    { key: 'ref', title: t('sales.ref'), render: (row) => row.ref, flex: 0.8, nowrap: true },
    {
      key: 'customer',
      title: t('sales.customer'),
      render: (row) =>
        data.customers.find((customer) => customer.id === row.customerId)?.name ?? t('pos.walkIn'),
      flex: 1.6,
    },
    {
      key: 'total',
      title: t('sales.total'),
      render: (row) => formatMoney(locale, row.total),
      flex: 1,
      nowrap: true,
    },
    {
      key: 'status',
      title: t('sales.status'),
      render: (row) => (
        <StatusBadge
          label={t(row.paid >= row.total ? 'status.paid' : 'status.pending')}
          tone={row.paid >= row.total ? 'success' : 'warning'}
        />
      ),
      flex: 1,
    },
  ]

  return (
    <Screen>
      <PageHeader
        title={t('home.title')}
        overline={t('home.overline')}
        action={
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/pos')}
            className="min-h-11 flex-row items-center gap-2 rounded-control bg-blue-500 px-4 active:bg-blue-600"
          >
            <ShoppingCart size={17} color="#FFFFFF" />
            <Text className="text-sm font-semibold text-white">{t('home.newSale')}</Text>
          </Pressable>
        }
      />

      <View className="flex-row flex-wrap gap-3">
        <KpiCard
          label={t('home.todaySales')}
          value={formatMoney(locale, todayTotal)}
          hint={`${todaySales.length} ${t('home.salesCount')}`}
          {...(delta === undefined ? {} : { delta: `${delta >= 0 ? '+' : ''}${delta} %` })}
          icon={<TrendingUp size={18} color={colors.brand} />}
        />
        <KpiCard
          label={t('home.cashPosition')}
          value={formatMoney(locale, session === undefined ? centimes(0) : expectedCash(session))}
          hint={session === undefined ? t('home.registerNotOpen') : t('pos.registerOpen')}
          icon={<Wallet size={18} color={colors.brand} />}
        />
        <KpiCard
          label={t('home.creditOwed')}
          value={formatMoney(locale, creditOwed)}
          hint={`${data.customers.filter((customer) => customerBalance(data, customer.id) > 0).length} ${t('nav.customers').toLowerCase()}`}
          tone={Number(creditOwed) > 0 ? 'warning' : 'positive'}
          icon={<CircleDollarSign size={18} color={colors.warning} />}
        />
        <KpiCard
          label={t('home.lowStockAlerts')}
          value={String(lowStock.length)}
          hint={t('home.toRestock')}
          tone={lowStock.length > 0 ? 'warning' : 'positive'}
          icon={<AlertTriangle size={18} color={colors.warning} />}
        />
      </View>

      <Card>
        <SectionTitle title={t('home.quickActions')} />
        <View className="flex-row flex-wrap gap-2">
          {quickActions.map((action) => (
            <Pressable
              key={action.href}
              accessibilityRole="button"
              onPress={() => router.push(action.href)}
              className="min-h-12 flex-row items-center gap-2 rounded-control border border-line bg-white px-4 py-2 active:bg-blue-50 dark:border-lineDark dark:bg-surfaceDark-1 dark:active:bg-surfaceDark-2"
            >
              {action.icon}
              <Text className="text-sm font-semibold text-ink dark:text-textOnDark">
                {t(action.label)}
              </Text>
            </Pressable>
          ))}
        </View>
      </Card>

      <View className="flex-row flex-wrap gap-4">
        <Card className="min-w-[280px] flex-1">
          <SectionTitle
            title={t('home.lowStockAlerts')}
            hint={`${lowStock.length} ${t('home.toRestock').toLowerCase()}`}
            action={
              <Pressable accessibilityRole="button" onPress={() => router.push('/stock/alerts')}>
                <Text className="text-sm font-semibold text-blue-600 dark:text-linkOnDark">
                  {formatMessage(locale, 'home.viewAllAlerts', { count: lowStock.length })}
                </Text>
              </Pressable>
            }
          />
          {lowStock.length === 0 ? (
            <Text className="text-sm text-text2 dark:text-textOnDark2">{t('home.noAlerts')}</Text>
          ) : (
            lowStock.slice(0, 4).map((product) => {
              const stock = stocks.get(product.id)
              const qty = stock?.quantityMilli ?? 0
              return (
                <ListRow
                  key={product.id}
                  title={product.nameFr}
                  subtitle={`${formatQuantity(locale, qty, product.unit)} / ${formatQuantity(locale, product.minStockMilli, product.unit)}`}
                  trailing={
                    <StatusBadge
                      label={qty < 0 ? t('stock.negativeWarning') : t('status.low')}
                      tone={qty < 0 ? 'danger' : 'warning'}
                    />
                  }
                  onPress={() => router.push('/stock/alerts')}
                />
              )
            })
          )}
        </Card>

        <Card className="min-w-[280px] flex-1">
          <SectionTitle title={t('home.expiringSoon')} />
          {expiring.length === 0 ? (
            <Text className="text-sm text-text2 dark:text-textOnDark2">{t('alerts.noAlerts')}</Text>
          ) : (
            expiring.map((product) => (
              <ListRow
                key={product.id}
                title={product.nameFr}
                subtitle={formatMessage(locale, 'home.expiresOn', {
                  date: product.expiryDate ?? '',
                })}
                trailing={<CalendarClock size={18} color={colors.warning} />}
                onPress={() => router.push('/stock/alerts')}
              />
            ))
          )}
        </Card>
      </View>

      <View className="flex-row flex-wrap gap-4">
        <Card className="min-w-[280px] flex-1">
          <SectionTitle title={t('home.bestSellers')} />
          <View className="gap-3">
            {best.length === 0 ? (
              <Text className="text-sm text-text2 dark:text-textOnDark2">
                {t('reports.noData')}
              </Text>
            ) : (
              best.map((item) => (
                <ProgressBar
                  key={item.product.id}
                  label={item.product.nameFr}
                  trailing={formatQuantity(locale, item.quantityMilli, item.product.unit)}
                  value={(item.quantityMilli / topQty) * 100}
                />
              ))
            )}
          </View>
        </Card>

        <Card className="min-w-[280px] flex-1">
          <SectionTitle title={t('home.stockValue')} />
          <Text className="text-2xl font-bold text-ink dark:text-textOnDark">
            {formatMoney(locale, stockValue)}
          </Text>
          <Text className="mt-1 text-sm text-text2 dark:text-textOnDark2">
            {formatQuantity(locale, unitsMilli, 'piece')} ·{' '}
            {formatMessage(locale, 'products.count', { count: data.products.length })}
          </Text>
          <View className="mt-4 flex-row items-center justify-between">
            <View className="flex-row items-center gap-1.5">
              {delta === undefined || delta >= 0 ? (
                <TrendingUp size={16} color={colors.success} />
              ) : (
                <TrendingDown size={16} color={colors.danger} />
              )}
              <Text className="text-xs text-text2 dark:text-textOnDark2">
                {delta === undefined
                  ? t('reports.noData')
                  : `${delta >= 0 ? '+' : ''}${delta} % ${t('home.vsYesterday')}`}
              </Text>
            </View>
            <Receipt size={18} color={colors.brand} />
          </View>
        </Card>
      </View>

      <Card>
        <SectionTitle
          title={t('home.recentSales')}
          action={
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/sales')}
              className="flex-row items-center gap-1"
            >
              <Text className="text-sm font-semibold text-blue-600 dark:text-linkOnDark">
                {t('common.viewAll')}
              </Text>
              <ArrowRight size={14} color={colors.brand} />
            </Pressable>
          }
        />
        <DataTable
          columns={saleColumns}
          rows={recentSales}
          keyOf={(row) => row.id}
          emptyTitle={t('sales.empty')}
          emptyMessage={t('sales.emptyHint')}
        />
      </Card>

      <Card>
        <SectionTitle
          title={t('home.latestMovements')}
          action={
            <Pressable accessibilityRole="button" onPress={() => router.push('/stock/movements')}>
              <Text className="text-sm font-semibold text-blue-600 dark:text-linkOnDark">
                {t('common.viewAll')}
              </Text>
            </Pressable>
          }
        />
        <View>
          {recentMovements.map((movement) => {
            const product = data.products.find((item) => item.id === movement.productId)
            return (
              <ListRow
                key={movement.id}
                title={product?.nameFr ?? movement.productId}
                subtitle={formatCasablancaDateTime(movement.at)}
                trailing={
                  <Text
                    className={`text-sm font-semibold ${movement.quantityMilli < 0 ? 'text-red-700 dark:text-red-300' : 'text-emerald-700 dark:text-emerald-300'}`}
                  >
                    {movement.quantityMilli > 0 ? '+' : ''}
                    {formatQuantity(locale, movement.quantityMilli, product?.unit ?? 'piece')}
                  </Text>
                }
              />
            )
          })}
        </View>
      </Card>
    </Screen>
  )
}
