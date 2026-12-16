import { useLocalSearchParams } from 'expo-router'
import {
  AlertTriangle,
  Boxes,
  Download,
  MessageCircle,
  Package,
  Pencil,
  Plus,
  Upload,
} from 'lucide-react-native'
import type { ReactNode } from 'react'
import { useMemo, useState } from 'react'
import { Pressable, Text, TextInput, View } from 'react-native'
import {
  casablancaDateKey,
  centimes,
  formatCasablancaDateTime,
  parseAmountToCentimes,
  sumCentimes,
} from '@managie/domain'
import { formatMessage, formatMoney, formatQuantity, type TranslationKey } from '@managie/i18n'
import {
  Button,
  Card,
  ChoiceGroup,
  DataTable,
  EmptyState,
  KpiCard,
  PageHeader,
  Screen,
  SectionTitle,
  Sheet,
  StatusBadge,
  TextField,
  Toggle,
  type Column,
} from '@managie/ui'
import type { ProductFixture } from '@managie/fixtures'
import { downloadTextFile, openWhatsApp } from '../lib/export'
import { goBack } from '../lib/navigation'
import { useThemeColors } from '../lib/theme'
import { useDarkMode } from '../state/appearance'
import { useLocale } from '../state/locale'
import { lowStockProducts, parseCsvProducts, stockMap, useWorkspace } from '../state/workspace'

function parseQuantityMilli(text: string): number | undefined {
  const normalized = text.trim().replace(',', '.')
  if (!/^\d{1,9}(?:\.\d{1,3})?$/.test(normalized)) return undefined
  const [whole = '0', fraction = ''] = normalized.split('.')
  return Number(whole) * 1000 + Number(fraction.padEnd(3, '0'))
}

function useSearchState(): {
  readonly search: string
  readonly setSearch: (value: string) => void
  readonly filtered: (products: readonly ProductFixture[]) => readonly ProductFixture[]
} {
  const params = useLocalSearchParams<{ q?: string }>()
  const initial = typeof params.q === 'string' ? params.q : ''
  const [search, setSearch] = useState(initial)
  const filtered = (products: readonly ProductFixture[]): readonly ProductFixture[] => {
    const term = search.trim().toLocaleLowerCase()
    if (term.length === 0) return products
    return products.filter(
      (product) =>
        product.nameFr.toLocaleLowerCase().includes(term) ||
        product.nameAr.includes(term) ||
        product.sku.toLocaleLowerCase().includes(term) ||
        product.barcodes.some((barcode) => barcode.includes(term)),
    )
  }
  return { search, setSearch, filtered }
}

interface ProductFormState {
  readonly nameFr: string
  readonly nameAr: string
  readonly sku: string
  readonly barcodes: string
  readonly categoryId: string
  readonly supplierId: string
  readonly unit: ProductFixture['unit']
  readonly buyPrice: string
  readonly sellPrice: string
  readonly taxRateId: string
  readonly minStock: string
  readonly reorderQty: string
  readonly initialStock: string
  readonly expiryDate: string
}

function emptyForm(data: ReturnType<typeof useWorkspace.getState>['data']): ProductFormState {
  return {
    nameFr: '',
    nameAr: '',
    sku: '',
    barcodes: '',
    categoryId: data.categories[0]?.id ?? 'cat-grocery',
    supplierId: data.suppliers[0]?.id ?? '',
    unit: 'piece',
    buyPrice: '',
    sellPrice: '',
    taxRateId: data.business.taxRates[0]?.id ?? 'tva20',
    minStock: '5',
    reorderQty: '10',
    initialStock: '0',
    expiryDate: '',
  }
}

function formFromProduct(product: ProductFixture): ProductFormState {
  return {
    nameFr: product.nameFr,
    nameAr: product.nameAr,
    sku: product.sku,
    barcodes: product.barcodes.join(', '),
    categoryId: product.categoryId,
    supplierId: product.supplierId,
    unit: product.unit,
    buyPrice: (Number(product.purchasePrice) / 100).toFixed(2).replace('.', ','),
    sellPrice: (Number(product.sellPrice) / 100).toFixed(2).replace('.', ','),
    taxRateId: product.taxRateId,
    minStock: String(product.minStockMilli / 1000).replace('.', ','),
    reorderQty: String(product.reorderQtyMilli / 1000).replace('.', ','),
    initialStock: String(product.stockMilli / 1000).replace('.', ','),
    expiryDate: product.expiryDate ?? '',
  }
}

function ProductSheet({
  visible,
  product,
  onClose,
}: {
  readonly visible: boolean
  readonly product?: ProductFixture
  readonly onClose: () => void
}): ReactNode {
  const { t, locale } = useLocale()
  const { data, addProduct, updateProduct } = useWorkspace()
  const [form, setForm] = useState<ProductFormState>(() =>
    product === undefined ? emptyForm(data) : formFromProduct(product),
  )
  const [error, setError] = useState<string | undefined>(undefined)

  function update<K extends keyof ProductFormState>(key: K, value: ProductFormState[K]): void {
    setForm((current) => ({ ...current, [key]: value }))
  }

  function submit(): void {
    if (form.nameFr.trim().length === 0) {
      setError(t('products.requiredField'))
      return
    }
    const buy = parseAmountToCentimes(form.buyPrice.trim().length === 0 ? '0' : form.buyPrice)
    const sell = parseAmountToCentimes(form.sellPrice)
    if (!buy.ok || !sell.ok) {
      setError(t('products.invalidPrice'))
      return
    }
    const minStockMilli =
      parseQuantityMilli(form.minStock.trim().length === 0 ? '0' : form.minStock) ?? 0
    const reorderQtyMilli =
      parseQuantityMilli(form.reorderQty.trim().length === 0 ? '0' : form.reorderQty) ?? 0
    const initialStockMilli =
      parseQuantityMilli(form.initialStock.trim().length === 0 ? '0' : form.initialStock) ?? 0
    const base = {
      nameFr: form.nameFr.trim(),
      nameAr: form.nameAr.trim().length === 0 ? form.nameFr.trim() : form.nameAr.trim(),
      sku:
        form.sku.trim().length === 0
          ? `SKU-${Date.now().toString(36).toUpperCase()}`
          : form.sku.trim(),
      barcodes: form.barcodes
        .split(',')
        .map((code) => code.trim())
        .filter((code) => code.length > 0),
      categoryId: form.categoryId,
      supplierId: form.supplierId,
      unit: form.unit,
      purchasePrice: buy.value,
      sellPrice: sell.value,
      taxRateId: form.taxRateId,
      minStockMilli,
      reorderQtyMilli,
      initialStockMilli,
      ...(form.expiryDate.trim().length === 0 ? {} : { expiryDate: form.expiryDate.trim() }),
    }
    if (product === undefined) {
      addProduct(base)
    } else {
      updateProduct(product.id, base)
    }
    onClose()
  }

  return (
    <Sheet
      visible={visible}
      title={product === undefined ? t('products.new') : t('products.edit')}
      onClose={onClose}
    >
      <TextField
        label={t('products.nameFr')}
        value={form.nameFr}
        onChangeText={(value) => update('nameFr', value)}
      />
      <TextField
        label={t('products.nameAr')}
        value={form.nameAr}
        onChangeText={(value) => update('nameAr', value)}
      />
      <TextField
        label={t('products.sku')}
        value={form.sku}
        onChangeText={(value) => update('sku', value)}
        autoCapitalize="none"
      />
      <TextField
        label={t('products.barcodes')}
        value={form.barcodes}
        onChangeText={(value) => update('barcodes', value)}
        hint={t('products.barcodeHint')}
        autoCapitalize="none"
      />
      <ChoiceGroup
        label={t('products.category')}
        value={form.categoryId}
        options={data.categories.map((category) => category.id)}
        onChange={(value) => update('categoryId', value)}
        labelFor={(id) => {
          const category = data.categories.find((item) => item.id === id)
          return category === undefined ? id : locale === 'ar' ? category.nameAr : category.nameFr
        }}
      />
      {data.suppliers.length === 0 ? null : (
        <ChoiceGroup
          label={t('products.supplier')}
          value={form.supplierId}
          options={data.suppliers.map((supplier) => supplier.id)}
          onChange={(value) => update('supplierId', value)}
          labelFor={(id) => data.suppliers.find((item) => item.id === id)?.name ?? id}
        />
      )}
      <ChoiceGroup
        label={t('products.unit')}
        value={form.unit}
        options={['piece', 'kg', 'litre', 'pack']}
        onChange={(value) => update('unit', value)}
        labelFor={(unit) =>
          t(
            unit === 'kg'
              ? 'products.unitKg'
              : unit === 'litre'
                ? 'products.unitLitre'
                : unit === 'pack'
                  ? 'products.unitPack'
                  : 'products.unitPiece',
          )
        }
      />
      <View className="flex-row gap-3">
        <View className="flex-1">
          <TextField
            label={t('products.buyPrice')}
            value={form.buyPrice}
            onChangeText={(value) => update('buyPrice', value)}
            keyboardType="decimal-pad"
            placeholder="0,00"
          />
        </View>
        <View className="flex-1">
          <TextField
            label={t('products.sellPrice')}
            value={form.sellPrice}
            onChangeText={(value) => update('sellPrice', value)}
            keyboardType="decimal-pad"
            placeholder="0,00"
          />
        </View>
      </View>
      <ChoiceGroup
        label={t('products.tva')}
        value={form.taxRateId}
        options={data.business.taxRates.map((rate) => rate.id)}
        onChange={(value) => update('taxRateId', value)}
        labelFor={(id) => data.business.taxRates.find((rate) => rate.id === id)?.label ?? id}
      />
      <View className="flex-row gap-3">
        <View className="flex-1">
          <TextField
            label={t('products.minStock')}
            value={form.minStock}
            onChangeText={(value) => update('minStock', value)}
            keyboardType="decimal-pad"
          />
        </View>
        <View className="flex-1">
          <TextField
            label={t('products.reorderQty')}
            value={form.reorderQty}
            onChangeText={(value) => update('reorderQty', value)}
            keyboardType="decimal-pad"
          />
        </View>
      </View>
      {product === undefined ? (
        <TextField
          label={t('products.initialStock')}
          value={form.initialStock}
          onChangeText={(value) => update('initialStock', value)}
          keyboardType="decimal-pad"
        />
      ) : null}
      <TextField
        label={t('products.expiryDate')}
        value={form.expiryDate}
        onChangeText={(value) => update('expiryDate', value)}
        placeholder="AAAA-MM-JJ"
        autoCapitalize="none"
      />
      {error === undefined ? null : (
        <Text className="text-sm text-red-700 dark:text-red-300">{error}</Text>
      )}
      <View className="flex-row gap-2">
        <View className="flex-1">
          <Button label={t('common.cancel')} variant="secondary" onPress={onClose} fullWidth />
        </View>
        <View className="flex-1">
          <Button label={t('common.save')} onPress={submit} fullWidth />
        </View>
      </View>
    </Sheet>
  )
}

function ImportSheet({
  visible,
  onClose,
}: {
  readonly visible: boolean
  readonly onClose: () => void
}): ReactNode {
  const { t, locale } = useLocale()
  const { importProducts } = useWorkspace()
  const [csv, setCsv] = useState('')
  const parsed = useMemo(() => parseCsvProducts(csv), [csv])
  const template =
    'nameFr,nameAr,sku,barcode,category,unit,buyPrice,sellPrice,tva,minStock,initialStock'
  return (
    <Sheet visible={visible} title={t('products.importCsv')} onClose={onClose}>
      <Text className="text-sm text-text2 dark:text-textOnDark2">{t('products.pasteCsv')}</Text>
      <Button
        label={t('products.templateCsv')}
        variant="secondary"
        icon={<Download size={16} color="#0E1330" />}
        onPress={() => {
          void downloadTextFile('modele-catalogue-managie.csv', template, 'text/csv;charset=utf-8')
        }}
      />
      <TextField label="CSV" value={csv} onChangeText={setCsv} multiline autoCapitalize="none" />
      {csv.trim().length > 0 ? (
        <View className="gap-1 rounded-control bg-mist p-3 dark:bg-surfaceDark-2">
          <Text className="text-sm font-semibold text-ink dark:text-textOnDark">
            {formatMessage(locale, 'products.importConfirm', { count: parsed.rows.length })}
          </Text>
          {parsed.errors.length > 0 ? (
            <Text className="text-xs text-red-700 dark:text-red-300">
              {t('products.importErrors')}: {parsed.errors.join(' · ')}
            </Text>
          ) : null}
          {parsed.rows.slice(0, 3).map((row, index) => (
            <Text
              key={`${row.nameFr}-${index}`}
              className="text-xs text-text2 dark:text-textOnDark2"
            >
              {row.nameFr} · {formatMoney(locale, row.sellPrice)}
            </Text>
          ))}
        </View>
      ) : null}
      {parsed.rows.length === 0 && csv.trim().length > 0 ? (
        <Text className="text-sm text-red-700 dark:text-red-300">{t('products.importEmpty')}</Text>
      ) : null}
      <Button
        label={formatMessage(locale, 'products.importConfirm', { count: parsed.rows.length })}
        onPress={() => {
          if (parsed.rows.length === 0) return
          importProducts(parsed.rows)
          setCsv('')
          onClose()
        }}
        disabled={parsed.rows.length === 0}
        fullWidth
      />
    </Sheet>
  )
}

export function ProductsScreen(): ReactNode {
  const { t, locale } = useLocale()
  const colors = useThemeColors()
  const params = useLocalSearchParams<{ new?: string }>()
  const { data, exportCatalogueCsv } = useWorkspace()
  const { search, setSearch, filtered } = useSearchState()
  const [formOpen, setFormOpen] = useState(params.new === '1')
  const [editing, setEditing] = useState<ProductFixture | undefined>(undefined)
  const [importOpen, setImportOpen] = useState(false)
  const stocks = stockMap(data)
  const categoryName = (id: string): string => {
    const category = data.categories.find((item) => item.id === id)
    if (category === undefined) return id
    return locale === 'ar' ? category.nameAr : category.nameFr
  }
  const rows = filtered(data.products).map((product) => ({
    product,
    stock: stocks.get(product.id)?.quantityMilli ?? 0,
  }))
  const columns: Column<(typeof rows)[number]>[] = [
    {
      key: 'name',
      title: t('table.product'),
      flex: 2,
      render: (row) => (
        <View>
          <Text className="text-sm font-semibold text-ink dark:text-textOnDark">
            {row.product.nameFr}
          </Text>
          <Text className="text-xs text-textMuted dark:text-textOnDark2">{row.product.sku}</Text>
        </View>
      ),
    },
    {
      key: 'category',
      title: t('table.category'),
      flex: 1.2,
      render: (row) => categoryName(row.product.categoryId),
    },
    {
      key: 'stock',
      title: t('table.stock'),
      flex: 1,
      nowrap: true,
      render: (row) => formatQuantity(locale, row.stock, row.product.unit),
    },
    {
      key: 'price',
      title: t('table.price'),
      flex: 1,
      nowrap: true,
      render: (row) => formatMoney(locale, row.product.sellPrice),
    },
    {
      key: 'state',
      title: t('table.state'),
      flex: 1,
      render: (row) => (
        <StatusBadge
          label={row.stock < row.product.minStockMilli ? t('status.low') : t('status.inStock')}
          tone={row.stock < row.product.minStockMilli ? 'warning' : 'success'}
        />
      ),
    },
    {
      key: 'actions',
      title: t('common.actions'),
      flex: 0.8,
      render: (row) => (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${t('common.edit')} ${row.product.nameFr}`}
          onPress={() => {
            setEditing(row.product)
            setFormOpen(true)
          }}
          className="min-h-10 w-10 items-center justify-center rounded-control bg-blue-50 dark:bg-surfaceDark-2"
        >
          <Pencil size={16} color={colors.brand} />
        </Pressable>
      ),
    },
  ]

  return (
    <Screen>
      <PageHeader
        title={t('products.title')}
        overline={t('products.overline')}
        onBack={goBack}
        action={
          <View className="flex-row flex-wrap gap-2">
            <Button
              label={t('products.exportCsv')}
              variant="secondary"
              icon={<Download size={16} color="#0E1330" />}
              onPress={() => {
                void downloadTextFile(
                  'catalogue-managie.csv',
                  exportCatalogueCsv(),
                  'text/csv;charset=utf-8',
                )
              }}
            />
            <Button
              label={t('products.importCsv')}
              variant="secondary"
              icon={<Upload size={16} color="#0E1330" />}
              onPress={() => setImportOpen(true)}
            />
            <Button
              label={t('products.new')}
              icon={<Plus size={16} color="#FFFFFF" />}
              onPress={() => {
                setEditing(undefined)
                setFormOpen(true)
              }}
            />
          </View>
        }
      />
      <TextField
        label={t('products.search')}
        value={search}
        onChangeText={setSearch}
        placeholder={t('products.search')}
      />
      <DataTable
        columns={columns}
        rows={rows}
        keyOf={(row) => row.product.id}
        emptyTitle={t('products.noProducts')}
        emptyMessage={t('products.noProductsHint')}
        emptyActionLabel={t('products.new')}
        onEmptyAction={() => {
          setEditing(undefined)
          setFormOpen(true)
        }}
      />
      {formOpen ? (
        <ProductSheet
          visible={formOpen}
          {...(editing === undefined ? {} : { product: editing })}
          onClose={() => {
            setFormOpen(false)
            setEditing(undefined)
          }}
        />
      ) : null}
      <ImportSheet visible={importOpen} onClose={() => setImportOpen(false)} />
    </Screen>
  )
}

export function InventoryScreen(): ReactNode {
  const { t, locale } = useLocale()
  const dark = useDarkMode()
  const { data, adjustStock, applyPhysicalCount } = useWorkspace()
  const [countMode, setCountMode] = useState(false)
  const [counts, setCounts] = useState<Readonly<Record<string, string>>>({})
  const [adjusting, setAdjusting] = useState<ProductFixture | undefined>(undefined)
  const [adjustText, setAdjustText] = useState('')
  const [reason, setReason] = useState('correction')
  const [error, setError] = useState<string | undefined>(undefined)
  const [notice, setNotice] = useState<string | undefined>(undefined)
  const stocks = stockMap(data)
  const totalValue = sumCentimes([...stocks.values()].map((stock) => stock.value))
  const totalUnits = [...stocks.values()].reduce((sum, stock) => sum + stock.quantityMilli, 0)
  const rows = data.products.map((product) => ({
    product,
    stock: stocks.get(product.id)?.quantityMilli ?? 0,
    value: stocks.get(product.id)?.value ?? centimes(0),
  }))
  const columns: Column<(typeof rows)[number]>[] = [
    {
      key: 'product',
      title: t('table.product'),
      flex: 2,
      render: (row) => (
        <View>
          <Text className="text-sm font-semibold text-ink dark:text-textOnDark">
            {row.product.nameFr}
          </Text>
          <Text className="text-xs text-textMuted dark:text-textOnDark2">{row.product.sku}</Text>
        </View>
      ),
    },
    {
      key: 'stock',
      title: t('table.stock'),
      flex: 1,
      render: (row) => (
        <StatusBadge
          label={formatQuantity(locale, row.stock, row.product.unit)}
          tone={
            row.stock < 0 ? 'danger' : row.stock < row.product.minStockMilli ? 'warning' : 'neutral'
          }
        />
      ),
    },
    {
      key: 'threshold',
      title: t('table.threshold'),
      flex: 1,
      nowrap: true,
      render: (row) => formatQuantity(locale, row.product.minStockMilli, row.product.unit),
    },
    {
      key: 'value',
      title: t('table.value'),
      flex: 1,
      nowrap: true,
      render: (row) => formatMoney(locale, row.value),
    },
    {
      key: 'actions',
      title: t('common.actions'),
      flex: 1,
      render: (row) => (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setAdjusting(row.product)
            setAdjustText(String(row.stock / 1000).replace('.', ','))
            setReason('correction')
            setError(undefined)
          }}
          className="min-h-10 justify-center rounded-control bg-blue-50 px-3 dark:bg-surfaceDark-2"
        >
          <Text className="text-xs font-semibold text-blue-700 dark:text-linkOnDark">
            {t('stock.adjust')}
          </Text>
        </Pressable>
      ),
    },
  ]
  const reasonOptions: readonly { readonly id: string; readonly key: TranslationKey }[] = [
    { id: 'breakage', key: 'stock.reasonBreakage' },
    { id: 'theft', key: 'stock.reasonTheft' },
    { id: 'expired', key: 'stock.reasonExpired' },
    { id: 'correction', key: 'stock.reasonCorrection' },
  ]
  return (
    <Screen>
      <PageHeader
        title={t('stock.title')}
        overline={t('stock.overline')}
        action={
          <Button
            label={countMode ? t('common.close') : t('stock.countMode')}
            variant={countMode ? 'secondary' : 'primary'}
            onPress={() => setCountMode((value) => !value)}
          />
        }
      />
      <View className="flex-row flex-wrap gap-3">
        <KpiCard
          label={t('stock.stockValue')}
          value={formatMoney(locale, totalValue)}
          icon={<Boxes size={18} color="#3A3FE4" />}
        />
        <KpiCard
          label={t('stock.productsCount')}
          value={String(data.products.length)}
          hint={formatQuantity(locale, totalUnits, 'piece')}
          icon={<Package size={18} color="#3A3FE4" />}
        />
        <KpiCard
          label={t('home.lowStockAlerts')}
          value={String(lowStockProducts(data).length)}
          tone={lowStockProducts(data).length > 0 ? 'warning' : 'positive'}
          icon={<AlertTriangle size={18} color="#9A5B00" />}
        />
      </View>
      {notice === undefined ? null : (
        <Text className="rounded-control bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-100">
          {notice}
        </Text>
      )}
      {countMode ? (
        <Card>
          <SectionTitle title={t('stock.countMode')} hint={t('stock.countModeHint')} />
          <View className="gap-3">
            {data.products.map((product) => {
              const current = stocks.get(product.id)?.quantityMilli ?? 0
              return (
                <View key={product.id} className="flex-row items-center gap-3">
                  <View className="min-w-0 flex-1">
                    <Text className="text-sm font-semibold text-ink dark:text-textOnDark">
                      {product.nameFr}
                    </Text>
                    <Text className="text-xs text-textMuted dark:text-textOnDark2">
                      {t('stock.adjust')} · {formatQuantity(locale, current, product.unit)}
                    </Text>
                  </View>
                  <TextInput
                    accessibilityLabel={`${t('stock.countMode')} ${product.nameFr}`}
                    value={counts[product.id] ?? ''}
                    onChangeText={(value) =>
                      setCounts((currentCounts) => ({ ...currentCounts, [product.id]: value }))
                    }
                    placeholder={String(current / 1000).replace('.', ',')}
                    placeholderTextColor={dark ? '#8A94B0' : '#6B7090'}
                    keyboardType="decimal-pad"
                    className="min-h-11 w-24 rounded-control border border-line bg-white px-2 text-right text-sm text-ink dark:border-lineDark dark:bg-surfaceDark-2 dark:text-textOnDark"
                  />
                </View>
              )
            })}
          </View>
          <View className="mt-4">
            <Button
              label={t('stock.applyCount')}
              onPress={() => {
                const result: Record<string, number> = {}
                for (const [productId, text] of Object.entries(counts)) {
                  if (text.trim().length === 0) continue
                  const parsed = parseQuantityMilli(text)
                  if (parsed !== undefined) result[productId] = parsed
                }
                applyPhysicalCount(result)
                setCounts({})
                setCountMode(false)
                setNotice(t('stock.adjusted'))
              }}
              fullWidth
            />
          </View>
        </Card>
      ) : (
        <DataTable
          columns={columns}
          rows={rows}
          keyOf={(row) => row.product.id}
          emptyTitle={t('products.noProducts')}
          emptyMessage={t('products.noProductsHint')}
        />
      )}
      <Sheet
        visible={adjusting !== undefined}
        title={t('stock.adjustTitle')}
        onClose={() => setAdjusting(undefined)}
      >
        {adjusting === undefined ? null : (
          <>
            <Text className="text-sm font-semibold text-ink dark:text-textOnDark">
              {adjusting.nameFr}
            </Text>
            <TextField
              label={t('stock.quantityDelta')}
              value={adjustText}
              onChangeText={setAdjustText}
              keyboardType="decimal-pad"
            />
            <ChoiceGroup
              label={t('stock.reason')}
              value={reason}
              options={reasonOptions.map((item) => item.id)}
              onChange={setReason}
              labelFor={(id) =>
                t(reasonOptions.find((item) => item.id === id)?.key ?? 'stock.reasonCorrection')
              }
            />
            {error === undefined ? null : (
              <Text className="text-sm text-red-700 dark:text-red-300">{error}</Text>
            )}
            <Button
              label={t('stock.apply')}
              onPress={() => {
                const parsed = parseQuantityMilli(adjustText)
                if (parsed === undefined) {
                  setError(t('common.invalidValue'))
                  return
                }
                if (!adjustStock(adjusting.id, parsed, reason)) {
                  setError(t('stock.negativeWarning'))
                  return
                }
                setAdjusting(undefined)
                setNotice(t('stock.adjusted'))
              }}
              fullWidth
            />
          </>
        )}
      </Sheet>
    </Screen>
  )
}

export function CategoriesScreen(): ReactNode {
  const { t, locale } = useLocale()
  const { data } = useWorkspace()
  const stocks = stockMap(data)
  return (
    <Screen>
      <PageHeader title={t('nav.categories')} overline={t('products.overline')} onBack={goBack} />
      <View className="flex-row flex-wrap gap-3">
        {data.categories.map((category) => {
          const categoryProducts = data.products.filter(
            (product) => product.categoryId === category.id,
          )
          const value = sumCentimes(
            categoryProducts.map((product) => stocks.get(product.id)?.value ?? centimes(0)),
          )
          return (
            <Card key={category.id} className="min-w-[220px] flex-1">
              <Text className="text-base font-bold text-ink dark:text-textOnDark">
                {locale === 'ar' ? category.nameAr : category.nameFr}
              </Text>
              <Text className="mt-1 text-sm text-text2 dark:text-textOnDark2">
                {formatMessage(locale, 'products.count', { count: categoryProducts.length })}
              </Text>
              <Text className="mt-2 text-sm font-semibold text-blue-700 dark:text-linkOnDark">
                {formatMoney(locale, value)}
              </Text>
            </Card>
          )
        })}
      </View>
    </Screen>
  )
}

export function SuppliersScreen(): ReactNode {
  const { t, locale } = useLocale()
  const colors = useThemeColors()
  const { data } = useWorkspace()
  const lowStock = lowStockProducts(data)
  return (
    <Screen>
      <PageHeader title={t('nav.suppliers')} overline={t('products.overline')} onBack={goBack} />
      <View className="flex-row flex-wrap gap-3">
        {data.suppliers.map((supplier) => {
          const supplierProducts = data.products.filter(
            (product) => product.supplierId === supplier.id,
          )
          const toOrder = lowStock.filter((product) => product.supplierId === supplier.id)
          return (
            <Card key={supplier.id} className="min-w-[260px] flex-1">
              <Text className="text-base font-bold text-ink dark:text-textOnDark">
                {supplier.name}
              </Text>
              <Text className="mt-1 text-sm text-text2 dark:text-textOnDark2">
                {supplier.city} · {supplier.phone}
              </Text>
              <Text className="mt-1 text-xs text-textMuted dark:text-textOnDark2">
                {supplier.email}
              </Text>
              <View className="mt-3 flex-row items-center justify-between gap-2">
                <Text className="text-xs text-text2 dark:text-textOnDark2">
                  {formatMessage(locale, 'products.count', { count: supplierProducts.length })}
                  {toOrder.length > 0
                    ? ` · ${toOrder.length} ${t('alerts.lowStock').toLowerCase()}`
                    : ''}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    const items = (toOrder.length > 0 ? toOrder : supplierProducts).map(
                      (product) =>
                        `${product.nameFr} × ${String(product.reorderQtyMilli / 1000).replace('.', ',')}`,
                    )
                    const message = formatMessage(locale, 'alerts.orderMessage', {
                      items: items.join(', '),
                    })
                    openWhatsApp(supplier.phone, message)
                  }}
                  className="min-h-10 flex-row items-center gap-1.5 rounded-control bg-blue-50 px-3 dark:bg-surfaceDark-2"
                >
                  <MessageCircle size={15} color={colors.brand} />
                  <Text className="text-xs font-semibold text-blue-700 dark:text-linkOnDark">
                    {t('home.orderSupplier')}
                  </Text>
                </Pressable>
              </View>
            </Card>
          )
        })}
      </View>
    </Screen>
  )
}

export function MovementsScreen(): ReactNode {
  const { t, locale } = useLocale()
  const { data } = useWorkspace()
  const rows = [...data.movements].sort((a, b) => (a.at < b.at ? 1 : -1))
  const kindKey = (kind: (typeof rows)[number]['kind']): TranslationKey =>
    kind === 'sale'
      ? 'stock.movementSale'
      : kind === 'adjustment'
        ? 'stock.movementAdjustment'
        : kind === 'opening'
          ? 'stock.movementOpening'
          : 'stock.movementReturn'
  const columns: Column<(typeof rows)[number]>[] = [
    {
      key: 'date',
      title: t('table.date'),
      flex: 1.4,
      render: (row) => formatCasablancaDateTime(row.at),
    },
    {
      key: 'product',
      title: t('table.product'),
      flex: 1.8,
      render: (row) =>
        data.products.find((product) => product.id === row.productId)?.nameFr ?? row.productId,
    },
    {
      key: 'type',
      title: t('table.type'),
      flex: 1,
      render: (row) => (
        <StatusBadge
          label={t(kindKey(row.kind))}
          tone={row.quantityMilli < 0 ? 'warning' : row.kind === 'opening' ? 'info' : 'success'}
        />
      ),
    },
    {
      key: 'qty',
      title: t('table.qty'),
      flex: 1,
      nowrap: true,
      render: (row) => {
        const product = data.products.find((item) => item.id === row.productId)
        return `${row.quantityMilli > 0 ? '+' : ''}${formatQuantity(locale, row.quantityMilli, product?.unit ?? 'piece')}`
      },
    },
    {
      key: 'ref',
      title: t('table.ref'),
      flex: 1,
      render: (row) => row.reference ?? row.reason ?? '—',
    },
  ]
  return (
    <Screen>
      <PageHeader title={t('nav.movements')} overline={t('stock.overline')} onBack={goBack} />
      <DataTable
        columns={columns}
        rows={rows}
        keyOf={(row) => row.id}
        emptyTitle={t('stock.noMovements')}
        emptyMessage={t('stock.countModeHint')}
      />
    </Screen>
  )
}

export function AlertsScreen(): ReactNode {
  const { t, locale } = useLocale()
  const { data } = useWorkspace()
  const stocks = stockMap(data)
  const lowStock = lowStockProducts(data)
  const todayKey = casablancaDateKey(new Date().toISOString())
  const limit = casablancaDateKey(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString())
  const expiring = data.products.filter(
    (product) =>
      product.active &&
      product.expiryDate !== undefined &&
      product.expiryDate >= todayKey &&
      product.expiryDate <= limit,
  )
  return (
    <Screen>
      <PageHeader title={t('alerts.title')} overline={t('alerts.overline')} onBack={goBack} />
      <Card>
        <SectionTitle title={t('alerts.lowStock')} hint={`${lowStock.length}`} />
        {lowStock.length === 0 ? (
          <EmptyState title={t('alerts.noAlerts')} message={t('alerts.noAlertsHint')} />
        ) : (
          <View className="gap-3">
            {lowStock.map((product) => {
              const current = stocks.get(product.id)?.quantityMilli ?? 0
              const missing = Math.max(0, product.minStockMilli - current)
              const supplier = data.suppliers.find((item) => item.id === product.supplierId)
              const target = Math.max(product.reorderQtyMilli, missing)
              return (
                <View
                  key={product.id}
                  className="flex-row flex-wrap items-center justify-between gap-3 border-t border-line pt-3 first:border-t-0 first:pt-0 dark:border-lineDark"
                >
                  <View className="min-w-0 flex-1">
                    <Text className="text-sm font-semibold text-ink dark:text-textOnDark">
                      {product.nameFr}
                    </Text>
                    <Text className="mt-0.5 text-xs text-text2 dark:text-textOnDark2">
                      {formatQuantity(locale, current, product.unit)} /{' '}
                      {formatQuantity(locale, product.minStockMilli, product.unit)} ·{' '}
                      {t('alerts.missing')}: {formatQuantity(locale, missing, product.unit)}
                    </Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      const message = formatMessage(locale, 'alerts.orderMessage', {
                        items: `${product.nameFr} × ${String(target / 1000).replace('.', ',')}`,
                      })
                      openWhatsApp(supplier?.phone, message)
                    }}
                    className="min-h-11 flex-row items-center gap-2 rounded-control bg-blue-500 px-3 active:bg-blue-600"
                  >
                    <MessageCircle size={16} color="#FFFFFF" />
                    <Text className="text-xs font-semibold text-white">
                      {t('alerts.orderOnWhatsApp')}
                    </Text>
                  </Pressable>
                </View>
              )
            })}
          </View>
        )}
      </Card>
      <Card>
        <SectionTitle title={t('alerts.expiring')} hint={`${expiring.length}`} />
        {expiring.length === 0 ? (
          <Text className="text-sm text-text2 dark:text-textOnDark2">{t('alerts.noAlerts')}</Text>
        ) : (
          <View className="gap-2">
            {expiring.map((product) => (
              <View
                key={product.id}
                className="flex-row items-center justify-between gap-2 border-t border-line pt-2 first:border-t-0 first:pt-0 dark:border-lineDark"
              >
                <View className="min-w-0 flex-1">
                  <Text className="text-sm font-semibold text-ink dark:text-textOnDark">
                    {product.nameFr}
                  </Text>
                  <Text className="text-xs text-text2 dark:text-textOnDark2">
                    {formatMessage(locale, 'alerts.expiresOn', { date: product.expiryDate ?? '' })}
                  </Text>
                </View>
                <StatusBadge label={t('alerts.expiring')} tone="warning" />
              </View>
            ))}
          </View>
        )}
      </Card>
      <Toggle
        label={t('settings.allowNegativeStock')}
        hint={t('settings.allowNegativeStockHint')}
        value={data.business.allowNegativeStock}
        onChange={(value) => useWorkspace.getState().updateBusiness({ allowNegativeStock: value })}
      />
    </Screen>
  )
}
