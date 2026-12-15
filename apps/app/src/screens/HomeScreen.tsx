import { router } from 'expo-router'
import { formatMadAmount, formatWhen, translate } from '@managie/i18n'
import {
  Badge,
  Button,
  Card,
  DataTable,
  ListRow,
  ProgressBar,
  Screen,
  SectionTitle,
  StatTile,
} from '@managie/ui'
import { View } from 'react-native'
import { ScreenHeader } from '../components/AppShell'
import { useLocale } from '../state/locale'
import { useWorkspace } from '../state/workspace'

export function HomeScreen() {
  const { locale, t } = useLocale()
  const { workspace } = useWorkspace()
  const stockValue = workspace.products.reduce(
    (sum, product) => sum + product.stock * product.price,
    0,
  )
  const units = workspace.products.reduce((sum, product) => sum + product.stock, 0)
  const lowStock = workspace.products.filter((product) => product.stock < product.min)
  const todaySales = workspace.sales.filter((sale) => sale.at.startsWith("Aujourd'hui"))
  const todayTotal = todaySales.reduce((sum, sale) => sum + sale.total, 0)
  const best = workspace.topSales[0]?.qty ?? 1

  return (
    <Screen>
      <ScreenHeader
        title={t('home.title')}
        subtitle={t('app.tagline')}
        action={
          <Button label={t('home.newProduct')} onPress={() => router.push('/stock/products')} />
        }
      />
      <View className="flex-row flex-wrap gap-3">
        <StatTile label={t('home.stockValue')} value={formatMadAmount(stockValue)} />
        <StatTile
          label={t('home.unitsInStock')}
          value={String(units)}
          hint={`${workspace.products.length} ${t('table.references').toLowerCase()}`}
        />
        <StatTile
          label={t('home.lowStockAlerts')}
          value={String(lowStock.length)}
          hint={t('home.toRestock')}
        />
        <StatTile
          label={t('home.todaySales')}
          value={formatMadAmount(todayTotal)}
          hint={`${todaySales.length} ${t('nav.sales').toLowerCase()}`}
        />
      </View>

      <Card>
        <SectionTitle title={t('home.lowStockAlerts')} hint={t('home.toRestock')} />
        {lowStock.slice(0, 4).map((product) => (
          <ListRow
            key={product.id}
            title={product.name}
            subtitle={`${product.stock} / ${product.min}`}
            trailing={t('status.order')}
            onPress={() => router.push('/stock/alerts')}
          />
        ))}
      </Card>

      <Card>
        <SectionTitle title={t('home.latestMovements')} />
        <DataTable
          columns={[
            { key: 'product', title: t('table.product'), render: (row) => row.product, width: 190 },
            {
              key: 'type',
              title: t('table.type'),
              render: (row) =>
                translate(locale, row.type === 'Entrée' ? 'status.in' : 'status.out'),
              width: 100,
            },
            { key: 'qty', title: t('table.qty'), render: (row) => String(row.qty), width: 90 },
            {
              key: 'at',
              title: t('table.date'),
              render: (row) => formatWhen(locale, row.at),
              width: 180,
            },
            { key: 'by', title: t('table.by'), render: (row) => row.by, width: 110 },
          ]}
          rows={workspace.movements.slice(0, 4)}
          keyOf={(row) => row.id}
          emptyTitle={t('common.emptyTitle')}
          emptyMessage={t('common.emptyMessage')}
        />
      </Card>

      <Card>
        <SectionTitle title={t('home.bestSellers')} />
        <View className="gap-3">
          {workspace.topSales.slice(0, 3).map((item) => (
            <ProgressBar
              key={item.name}
              label={`${item.name} · ${item.qty} ${t('table.qty').toLowerCase()}`}
              value={(item.qty / best) * 100}
            />
          ))}
        </View>
      </Card>

      <Card>
        <SectionTitle title={t('home.recentSales')} />
        <DataTable
          columns={[
            { key: 'ref', title: t('table.ref'), render: (row) => row.ref, width: 100 },
            { key: 'client', title: t('table.client'), render: (row) => row.client, width: 180 },
            {
              key: 'items',
              title: t('table.items'),
              render: (row) => String(row.items),
              width: 80,
            },
            {
              key: 'total',
              title: t('table.total'),
              render: (row) => formatMadAmount(row.total),
              width: 120,
            },
            {
              key: 'status',
              title: t('table.status'),
              render: (row) =>
                translate(locale, row.status === 'Payée' ? 'status.paid' : 'status.pending'),
              width: 110,
            },
          ]}
          rows={workspace.sales.slice(0, 4)}
          keyOf={(row) => row.id}
          emptyTitle={t('common.emptyTitle')}
          emptyMessage={t('common.emptyMessage')}
        />
      </Card>

      <Card>
        <Badge label={t('common.sampleData')} tone="warning" />
      </Card>
    </Screen>
  )
}
