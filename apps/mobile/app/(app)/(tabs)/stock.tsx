import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { ArrowLeftRight, ClipboardList, Search, Warehouse } from 'lucide-react-native'
import { View } from 'react-native'
import { unwrap } from '@managie/api-client'
import {
  Badge,
  Button,
  Card,
  EmptyState,
  InlineAlert,
  LoadingState,
  Page,
  TextField,
  Txt,
  useToast,
} from '@/components/ui'
import { api } from '@/lib/api'
import { errorMessage, parseQtyInput, qtyToInput } from '@/lib/format'
import { useI18n } from '@/state/i18n'
import { useAppTheme } from '@/state/theme'

export default function StockScreen() {
  const { t, money, qty } = useI18n()
  const { colors, spacing, radius } = useAppTheme()
  const toast = useToast()
  const router = useRouter()
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [countMode, setCountMode] = useState(false)
  const [counts, setCounts] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const query = useQuery({
    queryKey: ['stock'],
    queryFn: async () => unwrap(await api.GET('/v1/stock')),
  })
  const levels = useMemo(() => query.data ?? [], [query.data])
  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return levels
      .filter((item) => !needle || item.name.toLowerCase().includes(needle) || item.sku.toLowerCase().includes(needle))
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [levels, search])

  const totalValue = levels.reduce((sum, level) => sum + level.value, 0)

  const applyCount = async () => {
    setError(null)
    const items: { product_id: string; counted_milli: number }[] = []
    for (const level of levels) {
      const raw = counts[level.product_id]
      if (raw === undefined || raw.trim() === '') continue
      const counted = parseQtyInput(raw)
      if (Number.isNaN(counted) || counted < 0) {
        setError(t('common.invalidValue'))
        return
      }
      if (counted !== level.quantity_milli) items.push({ product_id: level.product_id, counted_milli: counted })
    }
    if (items.length === 0) {
      toast.info(t('reports.noData'))
      return
    }
    setBusy(true)
    try {
      unwrap(await api.POST('/v1/stock/counts', { body: { items, reason: t('stock.reasonCount') } }))
      toast.success(t('stock.adjusted'))
      setCounts({})
      setCountMode(false)
      await queryClient.invalidateQueries()
    } catch (err) {
      setError(errorMessage(t, err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Page
      title={t('stock.title')}
      subtitle={t('stock.overline')}
      overline={t('nav.inventory')}
      right={
        <Button
          label={t('stock.movements')}
          variant="secondary"
          size="sm"
          icon={<ArrowLeftRight size={15} color={colors.text} />}
          onPress={() => router.push('/movements' as never)}
        />
      }
    >
      {error ? <InlineAlert tone="danger">{error}</InlineAlert> : null}
      {query.error ? <InlineAlert tone="danger">{errorMessage(t, query.error)}</InlineAlert> : null}
      {countMode ? <InlineAlert tone="info">{t('stock.countModeHint')}</InlineAlert> : null}

      <View style={{ flexDirection: 'row', gap: spacing[3] }}>
        <Card style={{ flex: 1, gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Txt variant="tiny" weight="700">
              {t('stock.stockValue')}
            </Txt>
            <Warehouse size={15} color={colors.primary} />
          </View>
          <Txt size={20} weight="700" numberOfLines={1} mono>
            {money(totalValue)}
          </Txt>
        </Card>
        <Card style={{ flex: 1, gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Txt variant="tiny" weight="700">
              {t('stock.productsCount')}
            </Txt>
            <ClipboardList size={15} color={colors.primary} />
          </View>
          <Txt size={20} weight="700">
            {levels.length}
          </Txt>
        </Card>
      </View>

      {countMode ? (
        <View style={{ flexDirection: 'row', gap: spacing[2] }}>
          <View style={{ flex: 1 }}>
            <Button
              label={t('common.cancel')}
              variant="secondary"
              onPress={() => {
                setCountMode(false)
                setCounts({})
              }}
              fullWidth
            />
          </View>
          <View style={{ flex: 1 }}>
            <Button label={t('stock.applyCount')} loading={busy} onPress={() => void applyCount()} fullWidth />
          </View>
        </View>
      ) : (
        <Button
          label={t('stock.countMode')}
          variant="secondary"
          icon={<ClipboardList size={16} color={colors.text} />}
          onPress={() => setCountMode(true)}
          fullWidth
        />
      )}

      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Search size={16} color={colors.textMuted} />
          <View style={{ flex: 1 }}>
            <TextField
              value={search}
              onChangeText={setSearch}
              placeholder={t('stock.search')}
              autoCapitalize="none"
              autoCorrect={false}
              style={{ minHeight: 42, paddingVertical: 8 }}
            />
          </View>
        </View>
      </Card>

      {query.isLoading ? <LoadingState label={t('common.loading')} /> : null}
      {!query.isLoading && filtered.length === 0 ? (
        <Card>
          <EmptyState icon={<Warehouse size={22} color={colors.primary} />} title={t('products.noProducts')} description={t('products.noProductsHint')} />
        </Card>
      ) : null}

      <View style={{ gap: spacing[3] }}>
        {filtered.map((level) => (
          <Card key={level.product_id} style={{ gap: 8, borderRadius: radius.lg }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Txt size={15} weight="700" numberOfLines={1}>
                  {level.name}
                </Txt>
                <Txt variant="tiny" mono numberOfLines={1}>
                  {level.sku || '—'}
                </Txt>
              </View>
              {level.negative ? (
                <Badge label={t('stock.negativeWarning').split('.')[0] ?? t('status.low')} tone="danger" />
              ) : level.low_stock ? (
                <Badge label={t('status.low')} tone="warning" />
              ) : (
                <Badge label={t('status.inStock')} tone="success" />
              )}
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
              <View style={{ gap: 2 }}>
                <Txt variant="tiny">{t('table.qty')}</Txt>
                <Txt size={15} weight="700">
                  {qty(level.quantity_milli, level.unit)}
                </Txt>
              </View>
              <View style={{ gap: 2, alignItems: 'flex-end' }}>
                <Txt variant="tiny">{t('table.threshold')}</Txt>
                <Txt size={13}>{qty(level.min_stock_milli, level.unit)}</Txt>
              </View>
              <View style={{ gap: 2, alignItems: 'flex-end' }}>
                <Txt variant="tiny">{t('stock.stockValue')}</Txt>
                <Txt size={13} weight="700" mono>
                  {money(level.value)}
                </Txt>
              </View>
            </View>
            {countMode ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Txt variant="small" style={{ flex: 1 }}>
                  {t('stock.countMode')}
                </Txt>
                <TextField
                  value={counts[level.product_id] ?? ''}
                  onChangeText={(value) => setCounts((current) => ({ ...current, [level.product_id]: value }))}
                  placeholder={qtyToInput(Math.max(0, level.quantity_milli))}
                  keyboardType="decimal-pad"
                  style={{ width: 110, minHeight: 42, paddingVertical: 8, textAlign: 'center' }}
                />
              </View>
            ) : null}
          </Card>
        ))}
      </View>
      {countMode ? (
        <View style={{ flexDirection: 'row', gap: spacing[2] }}>
          <View style={{ flex: 1 }}>
            <Button
              label={t('common.cancel')}
              variant="secondary"
              onPress={() => {
                setCountMode(false)
                setCounts({})
              }}
              fullWidth
            />
          </View>
          <View style={{ flex: 1 }}>
            <Button label={t('stock.applyCount')} loading={busy} onPress={() => void applyCount()} fullWidth />
          </View>
        </View>
      ) : null}
    </Page>
  )
}
