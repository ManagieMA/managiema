import { formatMadAmount, formatWhen, translate, type Locale } from '@managie/i18n'
import type { Invoice, Movement, Product, Sale } from '@managie/api-client'
import { Badge, Card, DataTable, Screen, SectionTitle, StatTile, type Column } from '@managie/ui'
import { View } from 'react-native'
import { ScreenHeader } from '../components/AppShell'
import { useLocale } from '../state/locale'
import { useWorkspace } from '../state/workspace'

function stockState(locale: Locale, product: Product): string {
  const key =
    product.stock < product.min
      ? 'status.low'
      : product.stock < product.min * 1.2
        ? 'status.watch'
        : 'status.inStock'
  return translate(locale, key)
}

function invoiceStatus(locale: Locale, status: Invoice['status']): string {
  const key =
    status === 'Payée' ? 'status.paid' : status === 'En retard' ? 'status.late' : 'status.pending'
  return translate(locale, key)
}

type CategoryKey = 'category.grocery' | 'category.drinks' | 'category.fresh' | 'category.cleaning'

function categoryKey(name: string): CategoryKey {
  if (name === 'Boissons') return 'category.drinks'
  if (name === 'Frais') return 'category.fresh'
  if (name === 'Entretien') return 'category.cleaning'
  return 'category.grocery'
}

export function ProductsScreen() {
  const { t } = useLocale()
  const { workspace } = useWorkspace()
  const columns: Column<Product>[] = [
    { key: 'name', title: t('table.product'), render: (row) => row.name, width: 190 },
    { key: 'sku', title: t('table.references'), render: (row) => row.sku, width: 110 },
    {
      key: 'category',
      title: t('table.category'),
      render: (row) => t(categoryKey(row.category)),
      width: 130,
    },
    { key: 'stock', title: t('table.stock'), render: (row) => String(row.stock), width: 80 },
    {
      key: 'price',
      title: t('table.price'),
      render: (row) => formatMadAmount(row.price),
      width: 110,
    },
    { key: 'supplier', title: t('table.supplier'), render: (row) => row.supplier, width: 160 },
  ]
  return (
    <Screen>
      <ScreenHeader title={t('nav.products')} subtitle={t('app.tagline')} />
      <DataTable
        columns={columns}
        rows={workspace.products}
        keyOf={(row) => row.id}
        emptyTitle={t('common.emptyTitle')}
        emptyMessage={t('common.emptyMessage')}
      />
    </Screen>
  )
}

export function InventoryScreen() {
  const { locale, t } = useLocale()
  const { workspace } = useWorkspace()
  const columns: Column<Product>[] = [
    { key: 'name', title: t('table.product'), render: (row) => row.name, width: 190 },
    { key: 'stock', title: t('table.stock'), render: (row) => String(row.stock), width: 80 },
    { key: 'min', title: t('table.threshold'), render: (row) => String(row.min), width: 90 },
    {
      key: 'missing',
      title: t('table.missing'),
      render: (row) => String(Math.max(0, row.min - row.stock)),
      width: 90,
    },
    { key: 'state', title: t('table.state'), render: (row) => stockState(locale, row), width: 130 },
    {
      key: 'value',
      title: t('table.value'),
      render: (row) => formatMadAmount(row.stock * row.price),
      width: 120,
    },
  ]
  return (
    <Screen>
      <ScreenHeader title={t('nav.inventory')} subtitle={t('app.tagline')} />
      <DataTable
        columns={columns}
        rows={workspace.products}
        keyOf={(row) => row.id}
        emptyTitle={t('common.emptyTitle')}
        emptyMessage={t('common.emptyMessage')}
      />
    </Screen>
  )
}

export function CategoriesScreen() {
  const { locale, t } = useLocale()
  const { workspace } = useWorkspace()
  const grouped = Array.from(
    workspace.products.reduce((map, product) => {
      const current = map.get(product.category) ?? { references: 0, units: 0, value: 0 }
      current.references += 1
      current.units += product.stock
      current.value += product.stock * product.price
      map.set(product.category, current)
      return map
    }, new Map<string, { references: number; units: number; value: number }>()),
  ).map(([name, values]) => ({ name, ...values }))
  return (
    <Screen>
      <ScreenHeader title={t('nav.categories')} subtitle={t('app.tagline')} />
      <DataTable
        columns={[
          {
            key: 'name',
            title: t('table.category'),
            render: (row) => translate(locale, categoryKey(row.name)),
            width: 150,
          },
          {
            key: 'references',
            title: t('table.references'),
            render: (row) => String(row.references),
            width: 110,
          },
          { key: 'units', title: t('table.qty'), render: (row) => String(row.units), width: 100 },
          {
            key: 'value',
            title: t('table.value'),
            render: (row) => formatMadAmount(row.value),
            width: 130,
          },
        ]}
        rows={grouped}
        keyOf={(row) => row.name}
        emptyTitle={t('common.emptyTitle')}
        emptyMessage={t('common.emptyMessage')}
      />
    </Screen>
  )
}

export function SuppliersScreen() {
  const { t } = useLocale()
  const { workspace } = useWorkspace()
  return (
    <Screen>
      <ScreenHeader title={t('nav.suppliers')} subtitle={t('app.tagline')} />
      <DataTable
        columns={[
          { key: 'name', title: t('table.supplier'), render: (row) => row.name, width: 180 },
          { key: 'city', title: t('table.city'), render: (row) => row.city, width: 140 },
          { key: 'phone', title: t('table.phone'), render: (row) => row.phone, width: 150 },
          {
            key: 'products',
            title: t('table.product'),
            render: (row) => String(row.products),
            width: 100,
          },
        ]}
        rows={workspace.suppliers}
        keyOf={(row) => row.id}
        emptyTitle={t('common.emptyTitle')}
        emptyMessage={t('common.emptyMessage')}
      />
    </Screen>
  )
}

export function MovementsScreen() {
  const { locale, t } = useLocale()
  const { workspace } = useWorkspace()
  const columns: Column<Movement>[] = [
    { key: 'id', title: t('table.ref'), render: (row) => row.id, width: 110 },
    { key: 'product', title: t('table.product'), render: (row) => row.product, width: 190 },
    {
      key: 'type',
      title: t('table.type'),
      render: (row) => translate(locale, row.type === 'Entrée' ? 'status.in' : 'status.out'),
      width: 100,
    },
    { key: 'qty', title: t('table.qty'), render: (row) => String(row.qty), width: 90 },
    { key: 'at', title: t('table.date'), render: (row) => formatWhen(locale, row.at), width: 180 },
    { key: 'by', title: t('table.by'), render: (row) => row.by, width: 110 },
  ]
  return (
    <Screen>
      <ScreenHeader title={t('nav.movements')} subtitle={t('app.tagline')} />
      <DataTable
        columns={columns}
        rows={workspace.movements}
        keyOf={(row) => row.id}
        emptyTitle={t('common.emptyTitle')}
        emptyMessage={t('common.emptyMessage')}
      />
    </Screen>
  )
}

export function AlertsScreen() {
  const { locale, t } = useLocale()
  const { workspace } = useWorkspace()
  const low = workspace.products.filter((product) => product.stock < product.min)
  return (
    <Screen>
      <ScreenHeader title={t('nav.alerts')} subtitle={t('home.toRestock')} />
      <View className="flex-row flex-wrap gap-3">
        <StatTile label={t('home.lowStockAlerts')} value={String(low.length)} />
      </View>
      <DataTable
        columns={[
          { key: 'name', title: t('table.product'), render: (row) => row.name, width: 190 },
          { key: 'stock', title: t('table.stock'), render: (row) => String(row.stock), width: 90 },
          { key: 'min', title: t('table.threshold'), render: (row) => String(row.min), width: 90 },
          {
            key: 'missing',
            title: t('table.missing'),
            render: (row) => String(row.min - row.stock),
            width: 90,
          },
          {
            key: 'state',
            title: t('table.state'),
            render: () => translate(locale, 'status.order'),
            width: 120,
          },
        ]}
        rows={low}
        keyOf={(row) => row.id}
        emptyTitle={t('common.emptyTitle')}
        emptyMessage={t('common.emptyMessage')}
      />
    </Screen>
  )
}

export function SalesScreen() {
  const { locale, t } = useLocale()
  const { workspace } = useWorkspace()
  const columns: Column<Sale>[] = [
    { key: 'ref', title: t('table.ref'), render: (row) => row.ref, width: 100 },
    { key: 'client', title: t('table.client'), render: (row) => row.client, width: 180 },
    { key: 'items', title: t('table.items'), render: (row) => String(row.items), width: 90 },
    {
      key: 'total',
      title: t('table.total'),
      render: (row) => formatMadAmount(row.total),
      width: 120,
    },
    { key: 'at', title: t('table.date'), render: (row) => formatWhen(locale, row.at), width: 180 },
    {
      key: 'status',
      title: t('table.status'),
      render: (row) => translate(locale, row.status === 'Payée' ? 'status.paid' : 'status.pending'),
      width: 120,
    },
  ]
  return (
    <Screen>
      <ScreenHeader title={t('nav.sales')} subtitle={t('app.tagline')} />
      <DataTable
        columns={columns}
        rows={workspace.sales}
        keyOf={(row) => row.id}
        emptyTitle={t('common.emptyTitle')}
        emptyMessage={t('common.emptyMessage')}
      />
    </Screen>
  )
}

export function CustomersScreen() {
  const { t } = useLocale()
  const { workspace } = useWorkspace()
  return (
    <Screen>
      <ScreenHeader title={t('nav.customers')} subtitle={t('app.tagline')} />
      <DataTable
        columns={[
          { key: 'name', title: t('table.client'), render: (row) => row.name, width: 180 },
          { key: 'city', title: t('table.city'), render: (row) => row.city, width: 130 },
          { key: 'phone', title: t('table.phone'), render: (row) => row.phone, width: 150 },
          {
            key: 'orders',
            title: t('table.commands'),
            render: (row) => String(row.orders),
            width: 100,
          },
          {
            key: 'total',
            title: t('table.totalSpent'),
            render: (row) => formatMadAmount(row.total),
            width: 140,
          },
        ]}
        rows={workspace.clients}
        keyOf={(row) => row.id}
        emptyTitle={t('common.emptyTitle')}
        emptyMessage={t('common.emptyMessage')}
      />
    </Screen>
  )
}

export function InvoicesScreen() {
  const { locale, t } = useLocale()
  const { workspace } = useWorkspace()
  return (
    <Screen>
      <ScreenHeader title={t('nav.invoices')} subtitle={t('app.tagline')} />
      <DataTable
        columns={[
          { key: 'ref', title: t('table.invoice'), render: (row) => row.ref, width: 130 },
          { key: 'client', title: t('table.client'), render: (row) => row.client, width: 180 },
          {
            key: 'total',
            title: t('table.amount'),
            render: (row) => formatMadAmount(row.total),
            width: 130,
          },
          { key: 'due', title: t('table.due'), render: (row) => row.due, width: 140 },
          {
            key: 'status',
            title: t('table.status'),
            render: (row) => invoiceStatus(locale, row.status),
            width: 120,
          },
        ]}
        rows={workspace.invoices}
        keyOf={(row) => row.id}
        emptyTitle={t('common.emptyTitle')}
        emptyMessage={t('common.emptyMessage')}
      />
    </Screen>
  )
}

export function ReportsScreen() {
  const { t } = useLocale()
  const { workspace } = useWorkspace()
  const stockValue = workspace.products.reduce(
    (sum, product) => sum + product.stock * product.price,
    0,
  )
  const units = workspace.products.reduce((sum, product) => sum + product.stock, 0)
  const top = workspace.topSales[0]?.qty ?? 1
  return (
    <Screen>
      <ScreenHeader title={t('nav.reports')} subtitle={t('app.tagline')} />
      <View className="flex-row flex-wrap gap-3">
        <StatTile label={t('home.stockValue')} value={formatMadAmount(stockValue)} />
        <StatTile label={t('home.unitsInStock')} value={String(units)} />
        <StatTile
          label={t('home.lowStockAlerts')}
          value={String(workspace.products.filter((product) => product.stock < product.min).length)}
        />
      </View>
      <Card>
        <SectionTitle title={t('home.bestSellers')} />
        <View className="gap-3">
          {workspace.topSales.map((item) => (
            <View key={item.name} className="gap-1.5">
              <View className="flex-row justify-between">
                <Badge label={item.name} tone="brand" />
                <Badge label={String(item.qty)} />
              </View>
              <View className="h-2 overflow-hidden rounded-pill bg-blue-100">
                <View
                  className="h-full rounded-pill bg-blue-500"
                  style={{ width: `${(item.qty / top) * 100}%` }}
                />
              </View>
            </View>
          ))}
        </View>
      </Card>
    </Screen>
  )
}
