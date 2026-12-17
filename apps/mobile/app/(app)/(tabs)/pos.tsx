import { useCallback, useEffect, useMemo, useState } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Minus, Plus, Receipt, Share2, Trash2, Wallet } from 'lucide-react-native'
import { Pressable, Share, Switch, View } from 'react-native'
import { centimes, computeDocument, type TaxMode } from '@managie/domain'
import { isApiError, unwrap, type Schemas } from '@managie/api-client'
import {
  Badge,
  Button,
  Card,
  Dialog,
  EmptyState,
  IconButton,
  InlineAlert,
  KeyValueRow,
  LoadingState,
  Page,
  SectionTitle,
  SelectField,
  TextField,
  Txt,
} from '@/components/ui'
import { api } from '@/lib/api'
import { errorMessage, methodLabel, moneyToInput, parseMoneyInput, parseQtyInput, qtyToInput } from '@/lib/format'
import { queueSale } from '@/lib/offline'
import { useI18n } from '@/state/i18n'
import { useSession } from '@/state/session'
import { useAppTheme } from '@/state/theme'

type Product = Schemas['Product']
type Customer = Schemas['Customer']
type TaxRateRow = Schemas['TaxRateRow']
type SaleDetail = Schemas['SaleDetail']
type ZReport = Schemas['ZReport']

interface CartLine {
  key: string
  productId: string
  name: string
  unitPrice: number
  quantityMilli: number
  taxRateId: string
  unit: string
}

interface Tender {
  method: string
  amount: string
}

interface HeldTicket {
  id: string
  at: string
  lines: CartLine[]
  customerId: string | null
  note: string
}

type ReceiptState =
  | { kind: 'sale'; detail: SaleDetail }
  | { kind: 'offline'; total: number; lines: CartLine[]; customerId: string | null }

const METHODS = ['cash', 'card', 'cheque', 'transfer', 'mobile_wallet', 'bill_of_exchange', 'credit'] as const
const HELD_KEY = 'managie.mobile.heldTickets'

export default function PosScreen() {
  const { t, money, qty, dateTime } = useI18n()
  const { business } = useSession()
  const { colors, spacing } = useAppTheme()
  const queryClient = useQueryClient()

  const productsQuery = useQuery({
    queryKey: ['products'],
    queryFn: async () => unwrap(await api.GET('/v1/products')),
  })
  const customersQuery = useQuery({
    queryKey: ['customers'],
    queryFn: async () => unwrap(await api.GET('/v1/customers')),
  })
  const ratesQuery = useQuery({
    queryKey: ['tax-rates'],
    queryFn: async () => unwrap(await api.GET('/v1/tax-rates')),
  })
  const sessionQuery = useQuery({
    queryKey: ['cash', 'session'],
    queryFn: async () => unwrap(await api.GET('/v1/cash/session')),
  })

  const products = useMemo<Product[]>(() => productsQuery.data ?? [], [productsQuery.data])
  const customers = useMemo<Customer[]>(() => customersQuery.data ?? [], [customersQuery.data])
  const rates = useMemo<TaxRateRow[]>(() => ratesQuery.data ?? [], [ratesQuery.data])
  const openSession = sessionQuery.data ?? null

  const [search, setSearch] = useState('')
  const [cart, setCart] = useState<CartLine[]>([])
  const [customerId, setCustomerId] = useState('')
  const [note, setNote] = useState('')
  const [createInvoice, setCreateInvoice] = useState(false)
  const [dueDays, setDueDays] = useState('30')
  const [tenders, setTenders] = useState<Tender[]>([{ method: 'cash', amount: '' }])
  const [held, setHeld] = useState<HeldTicket[]>([])
  const [receipt, setReceipt] = useState<ReceiptState | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [openDialog, setOpenDialog] = useState(false)
  const [openingFloat, setOpeningFloat] = useState('0')
  const [movementDialog, setMovementDialog] = useState<'in' | 'out' | null>(null)
  const [movementAmount, setMovementAmount] = useState('')
  const [movementReason, setMovementReason] = useState('')
  const [closeDialog, setCloseDialog] = useState(false)
  const [countedCash, setCountedCash] = useState('')
  const [closeNotes, setCloseNotes] = useState('')
  const [zReport, setZReport] = useState<ZReport | null>(null)
  const [cashBusy, setCashBusy] = useState(false)

  useEffect(() => {
    void AsyncStorage.getItem(HELD_KEY)
      .then((raw) => {
        if (raw) {
          const parsed: unknown = JSON.parse(raw)
          if (Array.isArray(parsed)) setHeld(parsed as HeldTicket[])
        }
      })
      .catch(() => undefined)
  }, [])

  const persistHeld = useCallback((tickets: HeldTicket[]) => {
    setHeld(tickets)
    void AsyncStorage.setItem(HELD_KEY, JSON.stringify(tickets)).catch(() => undefined)
  }, [])

  const taxMode: TaxMode = business && !business.subject_to_tva ? 'exempt' : business?.default_tax_mode === 'ht' ? 'ht' : 'ttc'
  const rateById = useMemo(() => new Map(rates.map((rate) => [rate.id, rate])), [rates])

  const totals = useMemo(() => {
    if (cart.length === 0) return { net: 0, tax: 0, total: 0 }
    try {
      const result = computeDocument(
        cart.map((line, index) => ({
          id: String(index),
          unitPrice: centimes(Math.round(line.unitPrice)),
          quantityMilli: line.quantityMilli,
          taxRateBasisPoints: rateById.get(line.taxRateId)?.rate_bp ?? 0,
          taxMode,
        })),
      )
      return { net: Number(result.totalNet), tax: Number(result.totalTax), total: Number(result.totalGross) }
    } catch {
      const total = cart.reduce((sum, line) => sum + Math.round((line.unitPrice * line.quantityMilli) / 1000), 0)
      return { net: total, tax: 0, total }
    }
  }, [cart, rateById, taxMode])

  const resolvedTenders = useMemo(() => {
    let remaining = totals.total
    return tenders.map((tender) => {
      const raw = tender.amount.trim()
      const parsed = parseMoneyInput(raw)
      const amount = raw === '' ? Math.max(0, remaining) : Number.isNaN(parsed) ? 0 : parsed
      if (tender.method !== 'credit') remaining -= amount
      return { method: tender.method, amount }
    })
  }, [tenders, totals.total])

  const tendered = resolvedTenders.filter((tender) => tender.method !== 'credit').reduce((sum, tender) => sum + tender.amount, 0)
  const change = Math.max(0, tendered - totals.total)
  const shortfall = Math.max(0, totals.total - tendered)
  const hasCreditRow = tenders.some((tender) => tender.method === 'credit')
  const needsCustomer = shortfall > 0 || hasCreditRow
  const needsInvoice = createInvoice || shortfall > 0 || hasCreditRow

  const filteredProducts = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return products
      .filter((product) => product.active)
      .filter(
        (product) =>
          !needle ||
          product.name.toLowerCase().includes(needle) ||
          product.sku.toLowerCase().includes(needle) ||
          product.barcodes.some((code) => code.toLowerCase().includes(needle)),
      )
  }, [products, search])

  const addProduct = useCallback((product: Product, quantityMilli = 1000) => {
    if (!product.active) return
    setCart((current) => {
      const existing = current.find((line) => line.productId === product.id)
      if (existing) {
        return current.map((line) => (line.productId === product.id ? { ...line, quantityMilli: line.quantityMilli + quantityMilli } : line))
      }
      return [
        ...current,
        {
          key: `${product.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          productId: product.id,
          name: product.name,
          unitPrice: product.sell_price,
          quantityMilli,
          taxRateId: product.tax_rate_id,
          unit: product.unit,
        },
      ]
    })
  }, [])

  const setQty = (key: string, quantityMilli: number) => {
    setCart((current) => current.map((line) => (line.key === key ? { ...line, quantityMilli: Math.max(0, quantityMilli) } : line)))
  }

  const removeLine = (key: string) => setCart((current) => current.filter((line) => line.key !== key))

  const resetSale = () => {
    setCart([])
    setCustomerId('')
    setNote('')
    setCreateInvoice(false)
    setDueDays('30')
    setTenders([{ method: 'cash', amount: '' }])
    setError(null)
  }

  const holdTicket = () => {
    if (cart.length === 0) return
    const ticket: HeldTicket = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      at: new Date().toISOString(),
      lines: cart,
      customerId: customerId || null,
      note,
    }
    persistHeld([...held, ticket])
    resetSale()
  }

  const resumeTicket = (ticket: HeldTicket) => {
    setCart(ticket.lines)
    setCustomerId(ticket.customerId ?? '')
    setNote(ticket.note)
    persistHeld(held.filter((item) => item.id !== ticket.id))
  }

  const submitSale = async () => {
    setError(null)
    if (cart.length === 0) {
      setError(t('pos.errorEmpty'))
      return
    }
    if (cart.some((line) => line.quantityMilli <= 0)) {
      setError(t('pos.errorPayment'))
      return
    }
    if (needsCustomer && !customerId) {
      setError(t('pos.creditRequiresCustomer'))
      return
    }
    const payments = resolvedTenders.filter((tender) => tender.amount > 0).map((tender) => ({ method: tender.method, amount: tender.amount }))
    const payload = {
      customer_id: customerId || null,
      lines: cart.map((line) => ({ product_id: line.productId, quantity_milli: line.quantityMilli, unit_price: line.unitPrice })),
      payments,
      note: note.trim() || null,
      create_invoice: needsInvoice,
      due_days: Math.max(0, Number.parseInt(dueDays, 10) || 30),
    }
    setSubmitting(true)
    try {
      const detail = unwrap(await api.POST('/v1/sales', { body: payload }))
      setReceipt({ kind: 'sale', detail })
      resetSale()
      await queryClient.invalidateQueries()
    } catch (err) {
      if (isApiError(err) && err.status === 0) {
        try {
          await queueSale(payload)
          setReceipt({ kind: 'offline', total: totals.total, lines: cart, customerId: customerId || null })
          resetSale()
        } catch {
          setError(t('common.error'))
        }
      } else {
        setError(errorMessage(t, err))
      }
    } finally {
      setSubmitting(false)
    }
  }

  const openRegister = async () => {
    setCashBusy(true)
    setError(null)
    try {
      const value = openingFloat.trim() === '' ? 0 : parseMoneyInput(openingFloat)
      unwrap(await api.POST('/v1/cash/sessions', { body: { opening_float: Number.isNaN(value) ? 0 : value } }))
      await queryClient.invalidateQueries({ queryKey: ['cash'] })
      setOpenDialog(false)
      setOpeningFloat('0')
    } catch (err) {
      setError(errorMessage(t, err))
    } finally {
      setCashBusy(false)
    }
  }

  const addMovement = async () => {
    if (!movementDialog) return
    setCashBusy(true)
    setError(null)
    try {
      const amount = parseMoneyInput(movementAmount)
      if (Number.isNaN(amount) || amount <= 0) {
        setError(t('common.invalidValue'))
        return
      }
      unwrap(await api.POST('/v1/cash/movements', { body: { kind: movementDialog, amount, reason: movementReason.trim() || null } }))
      await queryClient.invalidateQueries({ queryKey: ['cash'] })
      setMovementDialog(null)
      setMovementAmount('')
      setMovementReason('')
    } catch (err) {
      setError(errorMessage(t, err))
    } finally {
      setCashBusy(false)
    }
  }

  const closeRegister = async () => {
    setCashBusy(true)
    setError(null)
    try {
      const counted = parseMoneyInput(countedCash)
      if (Number.isNaN(counted) || counted < 0) {
        setError(t('common.invalidValue'))
        return
      }
      const report = unwrap(await api.POST('/v1/cash/sessions/close', { body: { counted_cash: counted, notes: closeNotes.trim() || null } }))
      setZReport(report)
      setCloseDialog(false)
      setCountedCash('')
      setCloseNotes('')
      await queryClient.invalidateQueries({ queryKey: ['cash'] })
    } catch (err) {
      setError(errorMessage(t, err))
    } finally {
      setCashBusy(false)
    }
  }

  const receiptText = (() => {
    if (!receipt) return ''
    if (receipt.kind === 'offline') {
      return [
        business?.name ?? 'managie.ma',
        t('pos.saleDone'),
        ...receipt.lines.map((line) => `${line.name} x${qtyToInput(line.quantityMilli)} = ${money(Math.round((line.unitPrice * line.quantityMilli) / 1000))}`),
        `${t('pos.total')}: ${money(receipt.total)}`,
      ].join('\n')
    }
    const detail = receipt.detail
    return [
      business?.name ?? 'managie.ma',
      `${t('sales.ref')}: ${detail.sale.ref_}`,
      ...detail.lines.map((line) => `${line.name} x${qtyToInput(line.quantity_milli)} = ${money(line.gross)}`),
      `${t('pos.total')}: ${money(detail.sale.total)}`,
      detail.invoice_number ? `${t('invoices.number')}: ${detail.invoice_number}` : '',
    ]
      .filter(Boolean)
      .join('\n')
  })()

  const shareReceipt = () => {
    if (!receiptText) return
    void Share.share({ message: receiptText }).catch(() => undefined)
  }

  const productsLoading = productsQuery.isLoading || customersQuery.isLoading || ratesQuery.isLoading
  const methodOptions = METHODS.map((method) => ({ value: method, label: methodLabel(t, method) }))

  return (
    <Page
      title={t('pos.title')}
      subtitle={openSession ? `${t('pos.registerOpen')} · ${dateTime(openSession.opened_at)}` : t('pos.registerClosed')}
      overline={t('pos.overline')}
    >
      {error ? <InlineAlert tone="danger">{error}</InlineAlert> : null}

      <Card>
        <SectionTitle
          title={t('pos.title')}
          action={<Badge label={openSession ? t('pos.registerOpen') : t('pos.registerClosed')} tone={openSession ? 'success' : 'warning'} icon={<Wallet size={12} color={openSession ? colors.success : colors.warning} />} />}
        />
        {openSession ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Button label={t('pos.cashIn')} variant="secondary" size="sm" onPress={() => setMovementDialog('in')} />
            <Button label={t('pos.cashOut')} variant="secondary" size="sm" onPress={() => setMovementDialog('out')} />
            <Button
              label={t('pos.closeRegister')}
              variant="secondary"
              size="sm"
              onPress={() => {
                setCountedCash('')
                setCloseDialog(true)
              }}
            />
            <Badge label={`${t('table.opening')} ${money(openSession.opening_float)}`} tone="neutral" />
          </View>
        ) : (
          <Button label={t('pos.openRegister')} onPress={() => setOpenDialog(true)} fullWidth />
        )}
      </Card>

      <Card>
        <SectionTitle title={t('pos.addProduct')} />
        <TextField
          value={search}
          onChangeText={setSearch}
          placeholder={t('pos.searchProduct')}
          autoCapitalize="none"
          autoCorrect={false}
        />
        {productsLoading ? (
          <LoadingState label={t('common.loading')} />
        ) : filteredProducts.length === 0 ? (
          <EmptyState title={t('pos.emptyProducts')} description={t('products.noProductsHint')} />
        ) : (
          <View style={{ gap: 8 }}>
            {filteredProducts.slice(0, 40).map((product) => {
              const inCart = cart.find((line) => line.productId === product.id)
              return (
                <Pressable
                  key={product.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${product.name} ${money(product.sell_price)}`}
                  onPress={() => addProduct(product)}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    paddingHorizontal: 12,
                    paddingVertical: 11,
                    borderRadius: 14,
                    borderWidth: 1,
                    borderColor: colors.border,
                    backgroundColor: pressed ? colors.surfaceAlt : colors.bg === '#0B0D12' ? colors.surfaceAlt : colors.surface,
                    opacity: pressed ? 0.8 : 1,
                  })}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <Txt size={14} weight="700" numberOfLines={1}>
                      {product.name}
                    </Txt>
                    <Txt variant="tiny" numberOfLines={1}>
                      {product.sku || qty(0, product.unit)}
                    </Txt>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    <Txt size={14} weight="700" mono>
                      {money(product.sell_price)}
                    </Txt>
                    {inCart ? (
                      <Badge label={qty(inCart.quantityMilli, product.unit)} tone="info" />
                    ) : (
                      <Txt variant="tiny">{qtyToInput(1000 / 1000)}</Txt>
                    )}
                  </View>
                </Pressable>
              )
            })}
          </View>
        )}
      </Card>

      <Card>
        <SectionTitle
          title={t('pos.ticket')}
          action={
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              {cart.length > 0 ? (
                <IconButton label={t('pos.clear')} icon={<Trash2 size={18} color={colors.text2} />} onPress={resetSale} />
              ) : null}
              <Button label={t('pos.hold')} variant="secondary" size="sm" onPress={holdTicket} disabled={cart.length === 0} />
            </View>
          }
        />
        {cart.length === 0 ? (
          <Txt variant="small">{t('pos.cartEmptyHint')}</Txt>
        ) : (
          <View style={{ gap: spacing[3] }}>
            {cart.map((line) => (
              <View key={line.key} style={{ gap: 8, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Txt size={14} weight="700">
                      {line.name}
                    </Txt>
                    <Txt variant="tiny">
                      {money(line.unitPrice)} · {qty(line.quantityMilli, line.unit)}
                    </Txt>
                  </View>
                  <Txt size={14} weight="700" mono>
                    {money(Math.round((line.unitPrice * line.quantityMilli) / 1000))}
                  </Txt>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <IconButton
                    label={t('common.remove')}
                    icon={<Minus size={16} color={colors.text} />}
                    onPress={() => setQty(line.key, line.quantityMilli - (line.unit === 'kg' || line.unit === 'litre' ? 250 : 1000))}
                  />
                  <TextField
                    value={qtyToInput(line.quantityMilli)}
                    onChangeText={(value) => {
                      const parsed = parseQtyInput(value)
                      if (!Number.isNaN(parsed)) setQty(line.key, parsed)
                    }}
                    keyboardType="decimal-pad"
                    style={{ width: 82, textAlign: 'center', minHeight: 42, paddingVertical: 8 }}
                  />
                  <IconButton
                    label={t('common.add')}
                    icon={<Plus size={16} color={colors.text} />}
                    onPress={() => setQty(line.key, line.quantityMilli + (line.unit === 'kg' || line.unit === 'litre' ? 250 : 1000))}
                  />
                  <View style={{ flex: 1 }} />
                  <IconButton label={t('documents.removeLine')} icon={<Trash2 size={16} color={colors.danger} />} onPress={() => removeLine(line.key)} />
                </View>
              </View>
            ))}
          </View>
        )}

        <SelectField
          label={t('pos.customer')}
          value={customerId}
          options={[{ value: '', label: t('pos.walkIn') }, ...customers.map((customer) => ({ value: customer.id, label: customer.balance > 0 ? `${customer.name} · ${money(customer.balance)}` : customer.name }))]}
          onChange={setCustomerId}
          placeholder={t('pos.selectCustomer')}
        />

        <View style={{ gap: 4, padding: spacing[3], borderRadius: 14, backgroundColor: colors.surfaceAlt }}>
          <KeyValueRow label={t('pos.subtotal')} value={money(totals.net)} />
          <KeyValueRow label={t('pos.tva')} value={money(totals.tax)} />
          <View style={{ height: 1, backgroundColor: colors.border, marginVertical: 2 }} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <Txt size={15} weight="700">
              {t('pos.total')}
            </Txt>
            <Txt size={20} weight="700" mono>
              {money(totals.total)}
            </Txt>
          </View>
        </View>

        <View style={{ gap: 8 }}>
          <Txt variant="label">{t('pos.paymentMethod')}</Txt>
          {tenders.map((tender, index) => (
            <View key={index} style={{ gap: 6, padding: 10, borderRadius: 14, borderWidth: 1, borderColor: colors.border }}>
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <SelectField
                    value={tender.method}
                    options={methodOptions}
                    onChange={(value) =>
                      setTenders((current) =>
                        current.map((item, i) => (i === index ? { ...item, method: value, amount: value === 'credit' ? '' : item.amount } : item)),
                      )
                    }
                    disabled={tenders.length === 1}
                  />
                </View>
                {tenders.length > 1 ? (
                  <IconButton
                    label={t('common.remove')}
                    icon={<Trash2 size={16} color={colors.danger} />}
                    onPress={() => setTenders((current) => current.filter((_, i) => i !== index))}
                  />
                ) : null}
              </View>
              {tender.method !== 'credit' ? (
                <TextField
                  value={tender.amount}
                  onChangeText={(value) => setTenders((current) => current.map((item, i) => (i === index ? { ...item, amount: value } : item)))}
                  placeholder={moneyToInput(totals.total)}
                  keyboardType="decimal-pad"
                  label={`${methodLabel(t, tender.method)} — ${t('customers.amount')} (DH)`}
                />
              ) : null}
            </View>
          ))}
          <Button
            label={`+ ${t('pos.pay')}`}
            variant="ghost"
            size="sm"
            onPress={() => setTenders((current) => [...current, { method: 'card', amount: '' }])}
          />
          {tendered >= totals.total && totals.total > 0 ? <KeyValueRow label={t('pos.changeDue')} value={money(change)} strong /> : null}
          {shortfall > 0 && totals.total > 0 ? <KeyValueRow label={t('pos.credit')} value={money(shortfall)} strong /> : null}
        </View>

        <TextField label={t('documents.notes')} value={note} onChangeText={setNote} maxLength={200} />

        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Txt variant="label">{t('documents.facture')}</Txt>
            <Txt variant="tiny">{t('settings.invoicePrefix')}</Txt>
          </View>
          <Switch
            value={needsInvoice}
            disabled={shortfall > 0 || hasCreditRow}
            onValueChange={setCreateInvoice}
            trackColor={{ false: colors.border, true: colors.primary }}
            thumbColor={colors.surface}
          />
        </View>
        {needsInvoice ? (
          <TextField
            label={t('invoices.dueDate')}
            value={dueDays}
            onChangeText={setDueDays}
            keyboardType="number-pad"
            maxLength={3}
          />
        ) : null}

        <Button
          label={`${t('pos.completeSale')} · ${money(totals.total)}`}
          onPress={() => void submitSale()}
          loading={submitting}
          disabled={cart.length === 0}
          size="lg"
          icon={<Receipt size={18} color={colors.onPrimary} />}
          fullWidth
        />

        {held.length > 0 ? (
          <View style={{ gap: 6 }}>
            <Txt variant="label">
              {t('pos.heldTickets')} ({held.length})
            </Txt>
            {held.map((ticket) => (
              <View key={ticket.id} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingVertical: 6, borderTopWidth: 1, borderTopColor: colors.border }}>
                <Txt variant="small" style={{ flex: 1 }} numberOfLines={1}>
                  {dateTime(ticket.at)} · {ticket.lines.length} {t('sales.items')}
                </Txt>
                <Button label={t('pos.resume')} variant="ghost" size="sm" onPress={() => resumeTicket(ticket)} />
                <IconButton
                  label={t('common.delete')}
                  icon={<Trash2 size={15} color={colors.danger} />}
                  onPress={() => persistHeld(held.filter((item) => item.id !== ticket.id))}
                />
              </View>
            ))}
          </View>
        ) : null}
      </Card>

      <Dialog
        visible={openDialog}
        title={t('pos.openRegister')}
        description={t('cash.openRegisterHint')}
        onClose={() => setOpenDialog(false)}
        footer={
          <>
            <Button label={t('common.cancel')} variant="secondary" onPress={() => setOpenDialog(false)} />
            <Button label={t('pos.openSession')} loading={cashBusy} onPress={() => void openRegister()} />
          </>
        }
      >
        <TextField
          label={`${t('pos.openingFloat')} (DH)`}
          value={openingFloat}
          onChangeText={setOpeningFloat}
          keyboardType="decimal-pad"
          autoFocus
        />
      </Dialog>

      <Dialog
        visible={movementDialog !== null}
        title={movementDialog === 'in' ? t('pos.cashIn') : t('pos.cashOut')}
        onClose={() => setMovementDialog(null)}
        footer={
          <>
            <Button label={t('common.cancel')} variant="secondary" onPress={() => setMovementDialog(null)} />
            <Button label={t('common.confirm')} loading={cashBusy} onPress={() => void addMovement()} />
          </>
        }
      >
        <TextField
          label={`${t('customers.amount')} (DH)`}
          value={movementAmount}
          onChangeText={setMovementAmount}
          keyboardType="decimal-pad"
          autoFocus
        />
        <TextField label={t('stock.reason')} value={movementReason} onChangeText={setMovementReason} />
      </Dialog>

      <Dialog
        visible={closeDialog}
        title={t('cash.closeConfirm')}
        description={t('pos.countedCash')}
        onClose={() => setCloseDialog(false)}
        footer={
          <>
            <Button label={t('common.cancel')} variant="secondary" onPress={() => setCloseDialog(false)} />
            <Button label={t('pos.closeSession')} loading={cashBusy} onPress={() => void closeRegister()} />
          </>
        }
      >
        <TextField
          label={`${t('pos.countedCash')} (DH)`}
          value={countedCash}
          onChangeText={setCountedCash}
          keyboardType="decimal-pad"
          autoFocus
        />
        <TextField label={t('documents.notes')} value={closeNotes} onChangeText={setCloseNotes} multiline />
      </Dialog>

      <Dialog
        visible={zReport !== null}
        title={t('cash.zReport')}
        onClose={() => setZReport(null)}
        footer={<Button label={t('common.done')} onPress={() => setZReport(null)} />}
      >
        {zReport ? (
          <View style={{ gap: 10 }}>
            {zReport.by_method.map((item) => (
              <KeyValueRow key={item.method} label={`${methodLabel(t, item.method)} (${item.count})`} value={money(item.amount)} />
            ))}
            <KeyValueRow label={t('cash.salesTotal')} value={money(zReport.sales_total)} strong />
            <KeyValueRow label={t('table.opening')} value={money(zReport.session.opening_float)} />
            <KeyValueRow label={t('pos.cashIn')} value={money(zReport.cash_in)} />
            <KeyValueRow label={t('pos.cashOut')} value={money(zReport.cash_out)} />
            <KeyValueRow label={t('cash.expected')} value={money(zReport.expected_cash)} strong />
            <KeyValueRow label={t('cash.counted')} value={money(zReport.session.counted_cash ?? 0)} />
            <KeyValueRow label={t('cash.difference')} value={money(zReport.difference ?? 0)} strong />
          </View>
        ) : null}
      </Dialog>

      <Dialog
        visible={receipt !== null}
        title={t('pos.saleDone')}
        description={receipt ? (receipt.kind === 'offline' ? t('shell.offline') : receipt.detail.invoice_number ?? receipt.detail.sale.ref_) : undefined}
        onClose={() => setReceipt(null)}
        footer={
          <>
            <Button label={t('common.share')} variant="secondary" icon={<Share2 size={16} color={colors.text} />} onPress={shareReceipt} />
            <Button label={t('common.done')} onPress={() => setReceipt(null)} />
          </>
        }
      >
        {receipt ? (
          <View style={{ gap: 8 }}>
            {receipt.kind === 'offline' ? <InlineAlert tone="warning">{t('common.offline')}</InlineAlert> : null}
            {receipt.kind === 'offline'
              ? receipt.lines.map((line) => (
                  <View key={line.key} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                    <Txt size={13} style={{ flex: 1 }}>
                      {line.name} × {qtyToInput(line.quantityMilli)}
                    </Txt>
                    <Txt size={13} weight="700" mono>
                      {money(Math.round((line.unitPrice * line.quantityMilli) / 1000))}
                    </Txt>
                  </View>
                ))
              : receipt.detail.lines.map((line) => (
                  <View key={line.id} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                    <Txt size={13} style={{ flex: 1 }}>
                      {line.name} × {qtyToInput(line.quantity_milli)}
                    </Txt>
                    <Txt size={13} weight="700" mono>
                      {money(line.gross)}
                    </Txt>
                  </View>
                ))}
            <KeyValueRow
              label={t('pos.total')}
              value={money(receipt.kind === 'offline' ? receipt.total : receipt.detail.sale.total)}
              strong
            />
          </View>
        ) : null}
      </Dialog>
    </Page>
  )
}
