import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { unwrap, type Schemas } from '@managie/api-client'
import { Button, Chips, Dialog, InlineAlert, SelectField, TextField, useToast } from '@/components/ui'
import { api } from '@/lib/api'
import { errorMessage, parseMoneyInput, parseQtyInput } from '@/lib/format'
import { useI18n } from '@/state/i18n'

type Direction = 'in' | 'out' | 'purchase'

export function MovementDialog({
  visible,
  onClose,
  productId,
  defaultKind = 'in',
  onDone,
}: {
  visible: boolean
  onClose: () => void
  productId?: string | undefined
  defaultKind?: Direction | undefined
  onDone?: (() => void) | undefined
}) {
  const { t } = useI18n()
  const toast = useToast()
  const queryClient = useQueryClient()
  const [selectedProductId, setSelectedProductId] = useState('')
  const [direction, setDirection] = useState<Direction>(defaultKind)
  const [quantity, setQuantity] = useState('1')
  const [unitCost, setUnitCost] = useState('')
  const [reason, setReason] = useState(t('stock.reasonCorrection'))
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const productsQuery = useQuery({
    queryKey: ['products'],
    enabled: visible,
    queryFn: async () => unwrap(await api.GET('/v1/products')),
  })
  const products = useMemo(() => productsQuery.data ?? [], [productsQuery.data])
  const activeProductId = productId ?? selectedProductId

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
    const body: Schemas['MovementInput'] = {
      product_id: activeProductId,
      quantity_milli: signed,
      kind: direction === 'purchase' ? 'purchase' : 'adjustment',
      reason: reason.trim() || null,
    }
    if (direction === 'purchase' && unitCost.trim()) {
      const cost = parseMoneyInput(unitCost)
      if (Number.isNaN(cost) || cost < 0) {
        setError(t('common.invalidValue'))
        return
      }
      body.unit_cost = cost
    }
    setBusy(true)
    try {
      unwrap(await api.POST('/v1/stock/movements', { body }))
      toast.success(t('stock.adjusted'))
      await queryClient.invalidateQueries()
      setQuantity('1')
      setUnitCost('')
      onClose()
      onDone?.()
    } catch (err) {
      setError(errorMessage(t, err))
    } finally {
      setBusy(false)
    }
  }

  const close = () => {
    setError(null)
    onClose()
  }

  return (
    <Dialog
      visible={visible}
      title={t('stock.adjustTitle')}
      onClose={close}
      footer={
        <>
          <Button label={t('common.cancel')} variant="secondary" onPress={close} />
          <Button label={t('stock.apply')} loading={busy} onPress={() => void submit()} />
        </>
      }
    >
      {error ? <InlineAlert tone="danger">{error}</InlineAlert> : null}
      {!productId ? (
        <SelectField
          label={t('table.product')}
          value={selectedProductId}
          options={[{ value: '', label: '—' }, ...products.map((product) => ({ value: product.id, label: product.name }))]}
          onChange={setSelectedProductId}
          required
        />
      ) : null}
      <Chips
        options={[
          { value: 'in', label: t('stock.movementIn') },
          { value: 'out', label: t('stock.movementOut') },
          { value: 'purchase', label: `${t('stock.movementIn')} (+)` },
        ]}
        value={direction}
        onChange={(value) => setDirection(value as Direction)}
        fill
      />
      <TextField label={t('stock.quantityDelta')} value={quantity} onChangeText={setQuantity} keyboardType="decimal-pad" required />
      {direction === 'purchase' ? (
        <TextField label={`${t('products.buyPrice')} (DH)`} value={unitCost} onChangeText={setUnitCost} keyboardType="decimal-pad" />
      ) : null}
      <TextField label={t('stock.reason')} value={reason} onChangeText={setReason} />
    </Dialog>
  )
}
