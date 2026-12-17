import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeftRight, Plus, Search } from 'lucide-react'
import { unwrap } from '@managie/api-client'
import { Badge, Button, Card, EmptyState, InlineAlert, Input, PageHeader, Select, Skeleton } from '@managie/ui-web'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/format'
import { useI18n } from '@/lib/i18n'
import { MovementDialog } from './Stock'

function kindKey(kind: string): string {
  switch (kind) {
    case 'sale':
      return 'stock.movementSale'
    case 'adjustment':
      return 'stock.movementAdjustment'
    case 'opening':
      return 'stock.movementOpening'
    case 'return':
      return 'stock.movementReturn'
    case 'purchase':
      return 'stock.movementIn'
    case 'count':
      return 'stock.movementAdjustment'
    default:
      return 'stock.movementAdjustment'
  }
}

export function MovementsPage() {
  const { t, qty, dateTime } = useI18n()
  const [productId, setProductId] = useState('')
  const [search, setSearch] = useState('')
  const [adjustOpen, setAdjustOpen] = useState(false)

  const productsQuery = useQuery({ queryKey: ['products'], queryFn: async () => unwrap(await api.GET('/v1/products')) })
  const movementsQuery = useQuery({
    queryKey: ['movements', productId],
    queryFn: async () => unwrap(await api.GET('/v1/stock/movements', { params: { query: productId ? { product_id: productId, limit: 500 } : { limit: 500 } } })),
  })
  const products = productsQuery.data ?? []
  const productMap = useMemo(() => new Map(products.map((product) => [product.id, product])), [products])
  const movements = movementsQuery.data ?? []
  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase()
    if (!needle) return movements
    return movements.filter((movement) => {
      const product = productMap.get(movement.product_id)
      return (product?.name ?? '').toLowerCase().includes(needle) || (movement.reference ?? '').toLowerCase().includes(needle) || (movement.reason ?? '').toLowerCase().includes(needle)
    })
  }, [movements, productMap, search])

  return (
    <div className="page">
      <PageHeader
        title={t('stock.movements')}
        description={t('table.reference')}
        actions={
          <Button icon={<Plus className="icon" aria-hidden="true" />} onClick={() => setAdjustOpen(true)}>
            {t('stock.adjust')}
          </Button>
        }
      />
      {movementsQuery.error ? <InlineAlert tone="danger">{errorMessage(t, movementsQuery.error)}</InlineAlert> : null}
      <Card className="card-flush">
        <div className="card-pad filter-bar">
          <div className="search-input">
            <Search className="icon" aria-hidden="true" />
            <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('common.search')} aria-label={t('common.search')} />
          </div>
          <Select value={productId} onChange={(event) => setProductId(event.target.value)} aria-label={t('table.product')} style={{ maxWidth: 280 }}>
            <option value="">{t('common.all')}</option>
            {products.map((product) => (
              <option key={product.id} value={product.id}>
                {product.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="table-wrap">
          {movementsQuery.isLoading ? (
            <div className="card-pad stack">
              <Skeleton />
              <Skeleton />
              <Skeleton />
            </div>
          ) : filtered.length === 0 ? (
            <EmptyState icon={<ArrowLeftRight className="icon" aria-hidden="true" />} title={t('stock.noMovements')} />
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>{t('table.date')}</th>
                  <th>{t('table.product')}</th>
                  <th>{t('table.type')}</th>
                  <th className="right">{t('table.qty')}</th>
                  <th>{t('table.reference')}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((movement) => {
                  const product = productMap.get(movement.product_id)
                  const positive = movement.quantity_milli >= 0
                  return (
                    <tr key={movement.id}>
                      <td>{dateTime(movement.at)}</td>
                      <td>
                        <strong>{product?.name ?? movement.product_id.slice(0, 8)}</strong>
                        {movement.reason ? <div className="small muted">{movement.reason}</div> : null}
                      </td>
                      <td>
                        <Badge tone={movement.kind === 'sale' ? 'info' : positive ? 'success' : 'warning'}>{t(kindKey(movement.kind))}</Badge>
                      </td>
                      <td className="numeric">
                        <strong style={{ color: positive ? 'var(--m-success)' : 'var(--m-danger)' }}>
                          {positive ? '+' : '−'}
                          {qty(Math.abs(movement.quantity_milli), product?.unit ?? 'piece')}
                        </strong>
                      </td>
                      <td className="small muted">
                        {movement.reference ?? '—'}
                        {movement.unit_cost ? ` · ${(movement.unit_cost / 100).toFixed(2)} DH` : ''}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>
      </Card>
      <MovementDialog open={adjustOpen} onClose={() => setAdjustOpen(false)} />
    </div>
  )
}
