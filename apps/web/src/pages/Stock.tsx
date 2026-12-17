import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { ArrowLeftRight, ClipboardList, Search, Warehouse } from 'lucide-react'
import { unwrap } from '@managie/api-client'
import { Badge, Button, Card, Dialog, EmptyState, Field, InlineAlert, Input, PageHeader, Select, Skeleton, useToast } from '@managie/ui-web'
import { api } from '@/lib/api'
import { errorMessage, parseQtyInput, qtyToInput } from '@/lib/format'
import { useI18n } from '@/lib/i18n'

export function StockPage() {
  const { t, money, qty } = useI18n()
  const toast = useToast()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [countMode, setCountMode] = useState(false)
  const [counts, setCounts] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const query = useQuery({ queryKey: ['stock'], queryFn: async () => unwrap(await api.GET('/v1/stock')) })
  const levels = query.data ?? []
  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return levels.filter((item) => !needle || item.name.toLowerCase().includes(needle) || item.sku.toLowerCase().includes(needle)).slice().sort((a, b) => a.name.localeCompare(b.name))
  }, [levels, search])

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
      const movements = unwrap(await api.POST('/v1/stock/counts', { body: { items, reason: t('stock.reasonCount') } }))
      toast.success(t('stock.adjusted'))
      setCounts({})
      setCountMode(false)
      await queryClient.invalidateQueries()
      if (movements.length > 0) void navigate({ to: '/movements' })
    } catch (err) {
      setError(errorMessage(t, err))
    } finally {
      setBusy(false)
    }
  }

  const totalValue = levels.reduce((sum, level) => sum + level.value, 0)

  return (
    <div className="page">
      <PageHeader
        title={t('stock.title')}
        description={t('stock.overline')}
        actions={
          <>
            <Button variant="secondary" icon={<ArrowLeftRight className="icon" aria-hidden="true" />} onClick={() => void navigate({ to: '/movements' })}>
              {t('stock.movements')}
            </Button>
            {countMode ? (
              <>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setCountMode(false)
                    setCounts({})
                  }}
                >
                  {t('common.cancel')}
                </Button>
                <Button loading={busy} onClick={() => void applyCount()}>
                  {t('stock.applyCount')}
                </Button>
              </>
            ) : (
              <Button icon={<ClipboardList className="icon" aria-hidden="true" />} onClick={() => setCountMode(true)}>
                {t('stock.countMode')}
              </Button>
            )}
          </>
        }
      />
      {error ? <InlineAlert tone="danger">{error}</InlineAlert> : null}
      {query.error ? <InlineAlert tone="danger">{errorMessage(t, query.error)}</InlineAlert> : null}
      {countMode ? <InlineAlert tone="info">{t('stock.countModeHint')}</InlineAlert> : null}

      <div className="kpi-grid">
        <div className="kpi">
          <div className="kpi-top">
            <span className="kpi-label">{t('stock.stockValue')}</span>
            <span className="kpi-icon">
              <Warehouse className="icon" aria-hidden="true" />
            </span>
          </div>
          <span className="kpi-value">{money(totalValue)}</span>
        </div>
        <div className="kpi">
          <div className="kpi-top">
            <span className="kpi-label">{t('stock.productsCount')}</span>
            <span className="kpi-icon">
              <ClipboardList className="icon" aria-hidden="true" />
            </span>
          </div>
          <span className="kpi-value">{levels.length}</span>
        </div>
      </div>

      <Card className="card-flush">
        <div className="card-pad">
          <div className="search-input" style={{ maxWidth: 380 }}>
            <Search className="icon" aria-hidden="true" />
            <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('stock.search')} aria-label={t('stock.search')} />
          </div>
        </div>
        <div className="table-wrap">
          {query.isLoading ? (
            <div className="card-pad stack">
              <Skeleton />
              <Skeleton />
              <Skeleton />
            </div>
          ) : filtered.length === 0 ? (
            <EmptyState icon={<Warehouse className="icon" aria-hidden="true" />} title={t('products.noProducts')} description={t('products.noProductsHint')} />
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>{t('table.product')}</th>
                  <th className="right">{t('table.qty')}</th>
                  <th className="right">{t('table.threshold')}</th>
                  <th className="right">{t('stock.stockValue')}</th>
                  <th>{t('table.state')}</th>
                  {countMode ? <th className="right">{t('stock.countMode')}</th> : null}
                </tr>
              </thead>
              <tbody>
                {filtered.map((level) => (
                  <tr key={level.product_id}>
                    <td>
                      <strong>{level.name}</strong>
                      <div className="small muted mono">{level.sku || '—'}</div>
                    </td>
                    <td className="numeric">
                      <strong>{qty(level.quantity_milli, level.unit)}</strong>
                    </td>
                    <td className="numeric">{qty(level.min_stock_milli, level.unit)}</td>
                    <td className="numeric">{money(level.value)}</td>
                    <td>
                      {level.negative ? (
                        <Badge tone="danger">{t('stock.negativeWarning').split('.')[0]}</Badge>
                      ) : level.low_stock ? (
                        <Badge tone="warning">{t('status.low')}</Badge>
                      ) : (
                        <Badge tone="success">{t('status.inStock')}</Badge>
                      )}
                    </td>
                    {countMode ? (
                      <td className="numeric">
                        <input
                          className="qty-input"
                          aria-label={`${t('stock.countMode')} ${level.name}`}
                          inputMode="decimal"
                          placeholder={qtyToInput(Math.max(0, level.quantity_milli))}
                          value={counts[level.product_id] ?? ''}
                          onChange={(event) => setCounts({ ...counts, [level.product_id]: event.target.value })}
                        />
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Card>
      {countMode ? (
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <Button variant="secondary" onClick={() => setCountMode(false)}>
            {t('common.cancel')}
          </Button>
          <Button loading={busy} onClick={() => void applyCount()}>
            {t('stock.applyCount')}
          </Button>
        </div>
      ) : null}
    </div>
  )
}

export interface MovementDialogProps {
  open: boolean
  onClose: () => void
  productId?: string | undefined
  defaultKind?: 'in' | 'out' | 'purchase'
  onDone?: () => void
}

/** Shared adjust-stock dialog (used by Movements and Alerts). */
export function MovementDialog({ open, onClose, productId, defaultKind = 'in', onDone }: MovementDialogProps) {
  const { t } = useI18n()
  const toast = useToast()
  const queryClient = useQueryClient()
  const [selectedProduct, setSelectedProduct] = useState(productId ?? '')
  const [direction, setDirection] = useState<'in' | 'out' | 'purchase'>(defaultKind)
  const [quantity, setQuantity] = useState('1')
  const [unitCost, setUnitCost] = useState('')
  const [reason, setReason] = useState(t('stock.reasonCorrection'))
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const productsQuery = useQuery({
    queryKey: ['products'],
    enabled: open,
    queryFn: async () => unwrap(await api.GET('/v1/products')),
  })
  const products = productsQuery.data ?? []
  const activeProductId = productId ?? selectedProduct

  const submit = async () => {
    setError(null)
    const qtyValue = parseQtyInput(quantity)
    if (!activeProductId) {
      setError(t('products.requiredField'))
      return
    }
    if (Number.isNaN(qtyValue) || qtyValue <= 0) {
      setError(t('common.invalidValue'))
      return
    }
    const signed = direction === 'out' ? -qtyValue : qtyValue
    const body: { product_id: string; quantity_milli: number; kind: string; reason: string | null; unit_cost?: number | null } = {
      product_id: activeProductId,
      quantity_milli: signed,
      kind: direction === 'purchase' ? 'purchase' : 'adjustment',
      reason: reason.trim() || null,
    }
    if (direction === 'purchase' && unitCost.trim()) {
      const cost = Number(unitCost.replace(',', '.'))
      if (Number.isNaN(cost) || cost < 0) {
        setError(t('common.invalidValue'))
        return
      }
      body.unit_cost = Math.round(cost * 100)
    }
    setBusy(true)
    try {
      unwrap(await api.POST('/v1/stock/movements', { body }))
      toast.success(t('stock.adjusted'))
      await queryClient.invalidateQueries()
      onClose()
      onDone?.()
      setQuantity('1')
      setUnitCost('')
    } catch (err) {
      setError(errorMessage(t, err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value) onClose()
      }}
      title={t('stock.adjustTitle')}
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button loading={busy} onClick={() => void submit()}>
            {t('stock.apply')}
          </Button>
        </>
      }
    >
      {error ? <InlineAlert tone="danger">{error}</InlineAlert> : null}
      {!productId ? (
        <Field label={t('table.product')} htmlFor="mv-product" required>
          <Select id="mv-product" value={activeProductId} onChange={(event) => setSelectedProduct(event.target.value)}>
            <option value="">—</option>
            {products.map((product) => (
              <option key={product.id} value={product.id}>
                {product.name}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
      <div className="form-grid">
        <Field label={t('stock.adjustTitle')} htmlFor="mv-direction">
          <Select id="mv-direction" value={direction} onChange={(event) => setDirection(event.target.value as 'in' | 'out' | 'purchase')}>
            <option value="in">{t('stock.movementIn')}</option>
            <option value="out">{t('stock.movementOut')}</option>
            <option value="purchase">{t('stock.movementIn')} (+)</option>
          </Select>
        </Field>
        <Field label={t('stock.quantityDelta')} htmlFor="mv-qty" required>
          <Input id="mv-qty" inputMode="decimal" value={quantity} onChange={(event) => setQuantity(event.target.value)} autoFocus />
        </Field>
        {direction === 'purchase' ? (
          <Field label={`${t('products.buyPrice')} (DH)`} htmlFor="mv-cost">
            <Input id="mv-cost" inputMode="decimal" value={unitCost} onChange={(event) => setUnitCost(event.target.value)} />
          </Field>
        ) : null}
        <Field label={t('stock.reason')} htmlFor="mv-reason" className="span-2">
          <Input id="mv-reason" value={reason} onChange={(event) => setReason(event.target.value)} />
        </Field>
      </div>
    </Dialog>
  )
}
