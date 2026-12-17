import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeftRight, Search } from 'lucide-react-native'
import { View } from 'react-native'
import { unwrap, type Schemas } from '@managie/api-client'
import { Badge, Button, Card, EmptyState, InlineAlert, LoadingState, Page, SelectField, TextField, Txt } from '@/components/ui'
import { MovementDialog } from '@/components/MovementDialog'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/format'
import { useI18n } from '@/state/i18n'
import { useAppTheme } from '@/state/theme'
import { useState } from 'react'

type MovementRow = Schemas['StockMovementRow']

function kindKey(kind: string) {
  switch (kind) {
    case 'sale':
      return 'stock.movementSale' as const
    case 'opening':
      return 'stock.movementOpening' as const
    case 'return':
      return 'stock.movementReturn' as const
    case 'purchase':
      return 'stock.movementIn' as const
    default:
      return 'stock.movementAdjustment' as const
  }
}

export default function MovementsScreen() {
  const { t, qty, dateTime } = useI18n()
  const { colors } = useAppTheme()
  const [productId, setProductId] = useState('')
  const [search, setSearch] = useState('')
  const [adjustOpen, setAdjustOpen] = useState(false)

  const productsQuery = useQuery({
    queryKey: ['products'],
    queryFn: async () => unwrap(await api.GET('/v1/products')),
  })
  const movementsQuery = useQuery({
    queryKey: ['movements', productId],
    queryFn: async () =>
      unwrap(await api.GET('/v1/stock/movements', { params: { query: productId ? { product_id: productId, limit: 500 } : { limit: 500 } } })),
  })
  const products = useMemo(() => productsQuery.data ?? [], [productsQuery.data])
  const productMap = useMemo(() => new Map(products.map((product) => [product.id, product])), [products])
  const movements = useMemo<MovementRow[]>(() => movementsQuery.data ?? [], [movementsQuery.data])
  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase()
    if (!needle) return movements
    return movements.filter((movement) => {
      const product = productMap.get(movement.product_id)
      return (
        (product?.name ?? '').toLowerCase().includes(needle) ||
        (movement.reference ?? '').toLowerCase().includes(needle) ||
        (movement.reason ?? '').toLowerCase().includes(needle)
      )
    })
  }, [movements, productMap, search])

  return (
    <Page
      title={t('stock.movements')}
      subtitle={t('table.reference')}
      overline={t('nav.movements')}
      back
      right={<Button label={t('stock.adjust')} size="sm" onPress={() => setAdjustOpen(true)} />}
    >
      {movementsQuery.error ? <InlineAlert tone="danger">{errorMessage(t, movementsQuery.error)}</InlineAlert> : null}

      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Search size={16} color={colors.textMuted} />
          <View style={{ flex: 1 }}>
            <TextField
              value={search}
              onChangeText={setSearch}
              placeholder={t('common.search')}
              autoCapitalize="none"
              autoCorrect={false}
              style={{ minHeight: 42, paddingVertical: 8 }}
            />
          </View>
        </View>
        <SelectField
          value={productId}
          options={[{ value: '', label: t('common.all') }, ...products.map((product) => ({ value: product.id, label: product.name }))]}
          onChange={setProductId}
        />
      </Card>

      {movementsQuery.isLoading ? <LoadingState label={t('common.loading')} /> : null}
      {!movementsQuery.isLoading && filtered.length === 0 ? (
        <Card>
          <EmptyState icon={<ArrowLeftRight size={22} color={colors.primary} />} title={t('stock.noMovements')} />
        </Card>
      ) : null}

      <View style={{ gap: 10 }}>
        {filtered.map((movement) => {
          const product = productMap.get(movement.product_id)
          const positive = movement.quantity_milli >= 0
          return (
            <Card key={movement.id} style={{ gap: 6 }}>
              <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Txt size={14} weight="700" numberOfLines={1}>
                    {product?.name ?? movement.product_id.slice(0, 8)}
                  </Txt>
                  <Txt variant="tiny">{dateTime(movement.at)}</Txt>
                  {movement.reason ? (
                    <Txt variant="tiny" numberOfLines={1}>
                      {movement.reason}
                    </Txt>
                  ) : null}
                </View>
                <View style={{ alignItems: 'flex-end', gap: 4 }}>
                  <Txt size={14} weight="700" color={positive ? colors.success : colors.danger}>
                    {positive ? '+' : '−'}
                    {qty(Math.abs(movement.quantity_milli), product?.unit ?? 'piece')}
                  </Txt>
                  <Badge label={t(kindKey(movement.kind))} tone={movement.kind === 'sale' ? 'info' : positive ? 'success' : 'warning'} />
                </View>
              </View>
              {movement.reference || movement.unit_cost ? (
                <Txt variant="tiny" mono numberOfLines={1}>
                  {[movement.reference, movement.unit_cost ? `${(movement.unit_cost / 100).toFixed(2)} DH` : null].filter(Boolean).join(' · ')}
                </Txt>
              ) : null}
            </Card>
          )
        })}
      </View>

      <MovementDialog visible={adjustOpen} onClose={() => setAdjustOpen(false)} />
    </Page>
  )
}
