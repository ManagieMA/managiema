import {
  CheckCircle2,
  CreditCard,
  Minus,
  Plus,
  RotateCcw,
  ScanLine,
  Search,
  ShoppingCart,
  Trash2,
  Wallet,
  X,
} from 'lucide-react-native'
import type { ReactNode } from 'react'
import { useMemo, useState } from 'react'
import { Pressable, ScrollView, Text, TextInput, useWindowDimensions, View } from 'react-native'
import {
  centimes,
  computeDocument,
  formatCasablancaDateTime,
  parseAmountToCentimes,
  type Centimes,
  type PaymentMethod,
} from '@managie/domain'
import { formatMoney, formatQuantity, type TranslationKey } from '@managie/i18n'
import type { ProductFixture } from '@managie/fixtures'
import {
  Button,
  ChoiceGroup,
  IconButton,
  PageHeader,
  SectionTitle,
  Sheet,
  StatusBadge,
  TextField,
} from '@managie/ui'
import { openWhatsApp } from '../lib/export'
import { paymentMethodKeys } from '../lib/format'
import { useLocale } from '../state/locale'
import {
  effectiveTaxBasisPoints,
  expectedCash,
  openCashSession as findOpenCashSession,
  stockMap,
  useWorkspace,
  type AppInvoice,
  type AppSale,
  type CashSession,
  type HeldTicket,
} from '../state/workspace'

interface ReceiptState {
  readonly sale: AppSale
  readonly invoice?: AppInvoice
  readonly cashReceived?: Centimes
}

const paymentMethods: readonly PaymentMethod[] = [
  'cash',
  'card',
  'cheque',
  'transfer',
  'mobile_wallet',
  'bill_of_exchange',
  'credit',
]

const quickCash: readonly number[] = [2000, 5000, 10000, 20000]

function parseWeightMilli(text: string): number | undefined {
  const normalized = text.trim().replace(',', '.')
  if (!/^\d{1,6}(?:\.\d{1,3})?$/.test(normalized)) return undefined
  const [whole = '0', fraction = ''] = normalized.split('.')
  return Number(whole) * 1000 + Number(fraction.padEnd(3, '0'))
}

function moneyValue(text: string): Centimes {
  const parsed = parseAmountToCentimes(text)
  return parsed.ok ? parsed.value : centimes(0)
}

interface CartDraftLine {
  readonly product: ProductFixture
  readonly quantityMilli: number
  readonly taxRateBasisPoints: number
}

export function PosScreen(): ReactNode {
  const { t, locale } = useLocale()
  const { width } = useWindowDimensions()
  const wide = width >= 960
  const { data, completeSale, holdTicket, openCashSession, cashMovement, closeCashSession } =
    useWorkspace()
  const [search, setSearch] = useState('')
  const [cart, setCart] = useState<
    readonly { readonly productId: string; readonly quantityMilli: number }[]
  >([])
  const [weightDrafts, setWeightDrafts] = useState<Readonly<Record<string, string>>>({})
  const [customerId, setCustomerId] = useState<string | undefined>(undefined)
  const [discountText, setDiscountText] = useState('')
  const [cartOpen, setCartOpen] = useState(false)
  const [heldOpen, setHeldOpen] = useState(false)
  const [paymentOpen, setPaymentOpen] = useState(false)
  const [cashOpen, setCashOpen] = useState(false)
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash')
  const [cashReceivedText, setCashReceivedText] = useState('')
  const [receipt, setReceipt] = useState<ReceiptState | null>(null)
  const [error, setError] = useState<string | undefined>(undefined)
  const [notice, setNotice] = useState<string | undefined>(undefined)
  const [cashAmountText, setCashAmountText] = useState('')
  const [countedText, setCountedText] = useState('')
  const [lastClosed, setLastClosed] = useState<CashSession | undefined>(undefined)

  const stocks = stockMap(data)
  const session = findOpenCashSession(data)
  const discount = moneyValue(discountText)
  const cartDraft: readonly CartDraftLine[] = cart.flatMap((line) => {
    const product = data.products.find((item) => item.id === line.productId)
    if (product === undefined) return []
    return [
      {
        product,
        quantityMilli: line.quantityMilli,
        taxRateBasisPoints: effectiveTaxBasisPoints(data, product.taxRateId),
      },
    ]
  })
  const documentTotals = computeDocument(
    cartDraft.map((line, index) => ({
      id: `cart-${index}`,
      unitPrice: line.product.sellPrice,
      quantityMilli: line.quantityMilli,
      taxRateBasisPoints: line.taxRateBasisPoints,
      taxMode: data.business.defaultTaxMode === 'ht' ? 'ht' : 'ttc',
    })),
  )
  const totalDue = centimes(
    Math.max(
      0,
      Number(documentTotals.totalGross) -
        Math.min(Number(discount), Number(documentTotals.totalGross)),
    ),
  )
  const cartCountMilli = cart.reduce((sum, line) => sum + line.quantityMilli, 0)
  const cashReceived = moneyValue(cashReceivedText)
  const changeDue = centimes(Math.max(0, Number(cashReceived) - Number(totalDue)))
  const selectedCustomer = data.customers.find((customer) => customer.id === customerId)
  const canDiscount = true

  const filteredProducts = useMemo(() => {
    const term = search.trim().toLocaleLowerCase()
    return data.products.filter((product) => {
      if (!product.active) return false
      if (term.length === 0) return true
      return (
        product.nameFr.toLocaleLowerCase().includes(term) ||
        product.nameAr.includes(term) ||
        product.sku.toLocaleLowerCase().includes(term) ||
        product.barcodes.some((barcode) => barcode.includes(term))
      )
    })
  }, [data.products, search])

  function addToCart(product: ProductFixture): void {
    setError(undefined)
    setNotice(undefined)
    setCart((current) => {
      const existing = current.find((line) => line.productId === product.id)
      if (existing !== undefined) {
        return current.map((line) =>
          line.productId === product.id
            ? { ...line, quantityMilli: line.quantityMilli + 1000 }
            : line,
        )
      }
      return [...current, { productId: product.id, quantityMilli: 1000 }]
    })
    if (product.unit === 'kg' || product.unit === 'litre') {
      setWeightDrafts((drafts) => ({
        ...drafts,
        [product.id]: drafts[product.id] ?? '1',
      }))
    }
  }

  function setQuantity(productId: string, quantityMilli: number): void {
    setCart((current) =>
      quantityMilli <= 0
        ? current.filter((line) => line.productId !== productId)
        : current.map((line) => (line.productId === productId ? { ...line, quantityMilli } : line)),
    )
  }

  function clearCart(): void {
    setCart([])
    setDiscountText('')
    setCustomerId(undefined)
    setWeightDrafts({})
    setError(undefined)
  }

  function onHold(): void {
    if (cart.length === 0) {
      setError(t('pos.errorEmpty'))
      return
    }
    holdTicket({
      lines: cart,
      ...(customerId === undefined ? {} : { customerId }),
      discount,
    })
    clearCart()
    setNotice(t('pos.ticketHeld'))
    setCartOpen(false)
  }

  function onResume(ticket: HeldTicket): void {
    setCart(
      ticket.lines.map((line) => ({
        productId: line.productId,
        quantityMilli: line.quantityMilli,
      })),
    )
    setCustomerId(ticket.customerId)
    setDiscountText(
      ticket.discount > 0 ? String(Number(ticket.discount) / 100).replace('.', ',') : '',
    )
    setHeldOpen(false)
    setCartOpen(true)
  }

  function openPayment(): void {
    if (cart.length === 0) {
      setError(t('pos.errorEmpty'))
      return
    }
    setError(undefined)
    setPaymentMethod(customerId === undefined ? 'cash' : paymentMethod)
    setCashReceivedText(String(Number(totalDue) / 100).replace('.', ','))
    setPaymentOpen(true)
    setCartOpen(false)
  }

  function submitSale(): void {
    const result = completeSale({
      lines: cart,
      ...(customerId === undefined ? {} : { customerId }),
      paymentMethod,
      discount,
      ...(paymentMethod === 'cash' ? { cashReceived } : {}),
      createInvoice: paymentMethod === 'credit',
    })
    if (!result.ok) {
      const messageKey: TranslationKey =
        result.error === 'payment'
          ? 'pos.errorPayment'
          : result.error === 'customer'
            ? 'pos.creditRequiresCustomer'
            : result.error === 'negative_stock'
              ? 'pos.stockWarning'
              : 'pos.errorEmpty'
      setError(t(messageKey))
      return
    }
    setReceipt({
      sale: result.sale,
      ...(result.invoice === undefined ? {} : { invoice: result.invoice }),
      ...(paymentMethod === 'cash' ? { cashReceived } : {}),
    })
    setPaymentOpen(false)
    clearCart()
  }

  function shareReceipt(): void {
    if (receipt === null) return
    const lines = receipt.sale.lines.map((line) => {
      const product = data.products.find((item) => item.id === line.productId)
      return `${product?.nameFr ?? line.productId} × ${formatQuantity(locale, line.quantityMilli, product?.unit ?? 'piece')}`
    })
    const phone = selectedCustomer?.phone
    const message = [
      `${data.business.name || 'managie.ma'}`,
      `${t('pos.receipt')} ${receipt.sale.ref}`,
      ...lines,
      `${t('pos.total')}: ${formatMoney(locale, receipt.sale.total)}`,
      receipt.invoice === undefined ? '' : `${t('invoices.number')}: ${receipt.invoice.number}`,
    ]
      .filter((line) => line.length > 0)
      .join('\n')
    openWhatsApp(phone, message)
  }

  const cartPanel = (
    <View className="gap-3">
      <View className="flex-row items-center justify-between gap-2">
        <SectionTitle title={t('pos.title')} />
        {cart.length > 0 ? (
          <IconButton
            label={t('pos.clear')}
            icon={<Trash2 size={17} color="#B91C1C" />}
            onPress={clearCart}
          />
        ) : null}
      </View>

      <View className="gap-1.5">
        <Text className="text-sm font-semibold text-ink dark:text-white">{t('pos.customer')}</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8 }}
        >
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setCustomerId(undefined)
              if (paymentMethod === 'credit') setPaymentMethod('cash')
            }}
            className={`min-h-10 justify-center rounded-pill px-3.5 py-2 ${customerId === undefined ? 'bg-blue-500' : 'bg-mist dark:bg-surfaceDark-2'}`}
          >
            <Text
              className={`text-xs font-semibold ${customerId === undefined ? 'text-white' : 'text-ink dark:text-white'}`}
            >
              {t('pos.walkIn')}
            </Text>
          </Pressable>
          {data.customers.map((customer) => (
            <Pressable
              key={customer.id}
              accessibilityRole="button"
              onPress={() => setCustomerId(customer.id)}
              className={`min-h-10 justify-center rounded-pill px-3.5 py-2 ${customer.id === customerId ? 'bg-blue-500' : 'bg-mist dark:bg-surfaceDark-2'}`}
            >
              <Text
                className={`text-xs font-semibold ${customer.id === customerId ? 'text-white' : 'text-ink dark:text-white'}`}
              >
                {customer.name}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      {cartDraft.length === 0 ? (
        <View className="items-center rounded-card border border-dashed border-line px-4 py-8 dark:border-lineDark">
          <ShoppingCart size={26} color="#9EA3F2" />
          <Text className="mt-2 text-sm font-semibold text-ink dark:text-white">
            {t('pos.cartEmpty')}
          </Text>
          <Text className="mt-1 text-center text-xs text-text2 dark:text-textOnDark2">
            {t('pos.cartEmptyHint')}
          </Text>
        </View>
      ) : (
        <View className="gap-2">
          {cartDraft.map((line) => {
            const stock = stocks.get(line.product.id)
            const low = (stock?.quantityMilli ?? 0) - line.quantityMilli < 0
            const isWeight = line.product.unit === 'kg' || line.product.unit === 'litre'
            return (
              <View
                key={line.product.id}
                className="rounded-control border border-line bg-white p-3 dark:border-lineDark dark:bg-surfaceDark-1"
              >
                <View className="flex-row items-start justify-between gap-2">
                  <View className="min-w-0 flex-1">
                    <Text className="text-sm font-semibold text-ink dark:text-white">
                      {line.product.nameFr}
                    </Text>
                    <Text className="mt-0.5 text-xs text-text2 dark:text-textOnDark2">
                      {formatMoney(locale, line.product.sellPrice)} /{' '}
                      {formatQuantity(locale, 1000, line.product.unit)}
                    </Text>
                    {low && data.business.allowNegativeStock ? (
                      <Text className="mt-1 text-[11px] text-amberText dark:text-amber-200">
                        {t('pos.stockWarning')}
                      </Text>
                    ) : null}
                  </View>
                  <IconButton
                    label={t('common.delete')}
                    icon={<X size={15} color="#B91C1C" />}
                    onPress={() => setQuantity(line.product.id, 0)}
                  />
                </View>
                <View className="mt-2 flex-row items-center justify-between gap-2">
                  <View className="flex-row items-center gap-1.5">
                    <IconButton
                      label="-"
                      icon={<Minus size={15} color="#0E1330" />}
                      onPress={() =>
                        setQuantity(
                          line.product.id,
                          Math.max(0, line.quantityMilli - (isWeight ? 500 : 1000)),
                        )
                      }
                    />
                    {isWeight ? (
                      <TextInput
                        accessibilityLabel={t('pos.weight')}
                        value={weightDrafts[line.product.id] ?? String(line.quantityMilli / 1000)}
                        onChangeText={(text) => {
                          setWeightDrafts((drafts) => ({ ...drafts, [line.product.id]: text }))
                          const parsed = parseWeightMilli(text)
                          if (parsed !== undefined) setQuantity(line.product.id, parsed)
                        }}
                        keyboardType="decimal-pad"
                        className="min-h-10 w-20 rounded-control border border-line bg-white px-2 text-center text-sm text-ink dark:border-lineDark dark:bg-surfaceDark-2 dark:text-white"
                      />
                    ) : (
                      <Text className="min-w-11 text-center text-sm font-bold text-ink dark:text-white">
                        {formatQuantity(locale, line.quantityMilli, line.product.unit)}
                      </Text>
                    )}
                    <IconButton
                      label="+"
                      icon={<Plus size={15} color="#0E1330" />}
                      onPress={() =>
                        setQuantity(line.product.id, line.quantityMilli + (isWeight ? 500 : 1000))
                      }
                    />
                  </View>
                  <Text className="text-sm font-bold text-ink dark:text-white">
                    {formatMoney(
                      locale,
                      centimes(
                        Math.round((Number(line.product.sellPrice) * line.quantityMilli) / 1000),
                      ),
                    )}
                  </Text>
                </View>
              </View>
            )
          })}
        </View>
      )}

      {canDiscount ? (
        <TextField
          label={t('pos.discount')}
          value={discountText}
          onChangeText={setDiscountText}
          keyboardType="decimal-pad"
          placeholder="0,00"
        />
      ) : (
        <Text className="text-xs text-text2 dark:text-textOnDark2">
          {t('pos.discountNotAllowed')}
        </Text>
      )}

      <View className="gap-1 rounded-control bg-mist p-3 dark:bg-surfaceDark-2">
        <View className="flex-row justify-between">
          <Text className="text-sm text-text2 dark:text-textOnDark2">{t('pos.subtotal')}</Text>
          <Text className="text-sm text-ink dark:text-white">
            {formatMoney(locale, documentTotals.totalNet)}
          </Text>
        </View>
        <View className="flex-row justify-between">
          <Text className="text-sm text-text2 dark:text-textOnDark2">{t('pos.tva')}</Text>
          <Text className="text-sm text-ink dark:text-white">
            {formatMoney(locale, documentTotals.totalTax)}
          </Text>
        </View>
        {Number(discount) > 0 ? (
          <View className="flex-row justify-between">
            <Text className="text-sm text-text2 dark:text-textOnDark2">{t('pos.discount')}</Text>
            <Text className="text-sm text-ink dark:text-white">
              -{formatMoney(locale, discount)}
            </Text>
          </View>
        ) : null}
        <View className="mt-1 flex-row justify-between border-t border-line pt-2 dark:border-lineDark">
          <Text className="text-base font-bold text-ink dark:text-white">{t('pos.total')}</Text>
          <Text className="text-base font-bold text-ink dark:text-white">
            {formatMoney(locale, totalDue)}
          </Text>
        </View>
      </View>

      {error === undefined ? null : (
        <Text className="rounded-control bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-100">
          {error}
        </Text>
      )}
      {notice === undefined ? null : (
        <Text className="rounded-control bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-100">
          {notice}
        </Text>
      )}

      <View className="flex-row gap-2">
        <Button
          label={t('pos.hold')}
          variant="secondary"
          onPress={onHold}
          disabled={cart.length === 0}
        />
        <View className="flex-1">
          <Button
            label={t('pos.pay')}
            onPress={openPayment}
            disabled={cart.length === 0}
            fullWidth
          />
        </View>
      </View>
    </View>
  )

  return (
    <View className="flex-1 bg-mist dark:bg-ink">
      <View className="px-4 pt-4">
        <PageHeader
          title={t('pos.title')}
          overline={t('pos.overline')}
          action={
            <View className="flex-row items-center gap-2">
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setLastClosed(undefined)
                  setCashOpen(true)
                }}
                className="min-h-11 flex-row items-center gap-2 rounded-control border border-line bg-white px-3 dark:border-lineDark dark:bg-surfaceDark-1"
              >
                <Wallet size={17} color="#3A3FE4" />
                <Text className="text-xs font-semibold text-ink dark:text-white">
                  {session === undefined ? t('pos.registerClosed') : t('pos.registerOpen')}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => setHeldOpen(true)}
                className="min-h-11 flex-row items-center gap-2 rounded-control border border-line bg-white px-3 dark:border-lineDark dark:bg-surfaceDark-1"
              >
                <RotateCcw size={17} color="#3A3FE4" />
                <Text className="text-xs font-semibold text-ink dark:text-white">
                  {t('pos.heldTickets')} ({data.heldTickets.length})
                </Text>
              </Pressable>
            </View>
          }
        />
      </View>

      <View className="min-h-0 flex-1 flex-row">
        <View className="min-w-0 flex-1">
          <View className="px-4 pb-2 pt-3">
            <View className="flex-row items-center gap-2 rounded-control border border-line bg-white px-3 dark:border-lineDark dark:bg-surfaceDark-1">
              <Search size={17} color="#6B7090" />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder={t('pos.searchProduct')}
                placeholderTextColor="#6B7090"
                accessibilityLabel={t('pos.searchProduct')}
                className="min-h-12 flex-1 bg-transparent text-sm text-ink dark:text-white"
              />
              <ScanLine size={19} color="#3A3FE4" />
            </View>
          </View>
          <ScrollView
            className="flex-1"
            contentContainerStyle={{
              paddingHorizontal: 16,
              paddingBottom: wide ? 24 : 96,
              gap: 12,
            }}
            keyboardShouldPersistTaps="handled"
          >
            <View className="flex-row flex-wrap gap-3">
              {filteredProducts.map((product) => {
                const stock = stocks.get(product.id)?.quantityMilli ?? 0
                const low = stock < product.minStockMilli
                return (
                  <Pressable
                    key={product.id}
                    accessibilityRole="button"
                    accessibilityLabel={`${product.nameFr}, ${formatMoney(locale, product.sellPrice)}`}
                    onPress={() => addToCart(product)}
                    style={{ width: wide ? '31%' : '47%' }}
                    className="min-h-24 justify-between rounded-tile border border-line bg-white p-3 shadow-tinted active:bg-blue-50 dark:border-lineDark dark:bg-surfaceDark-1 dark:active:bg-surfaceDark-2"
                  >
                    <View>
                      <Text
                        numberOfLines={2}
                        className="text-sm font-semibold text-ink dark:text-white"
                      >
                        {product.nameFr}
                      </Text>
                      <Text className="mt-0.5 text-[11px] text-textMuted dark:text-textOnDark2">
                        {product.sku}
                      </Text>
                    </View>
                    <View className="mt-2 flex-row items-center justify-between gap-1">
                      <Text className="text-xs font-bold text-blue-700 dark:text-linkOnDark">
                        {formatMoney(locale, product.sellPrice)}
                      </Text>
                      <StatusBadge
                        label={
                          low ? t('pos.outOfStock') : formatQuantity(locale, stock, product.unit)
                        }
                        tone={low ? 'warning' : 'neutral'}
                      />
                    </View>
                  </Pressable>
                )
              })}
            </View>
            {filteredProducts.length === 0 ? (
              <Text className="py-6 text-center text-sm text-text2 dark:text-textOnDark2">
                {t('pos.emptyProducts')}
              </Text>
            ) : null}
          </ScrollView>

          {wide ? null : (
            <View className="flex-row items-center gap-3 border-t border-line bg-white px-4 py-3 dark:border-lineDark dark:bg-surfaceDark-1">
              <Pressable
                accessibilityRole="button"
                onPress={() => setCartOpen(true)}
                className="min-w-0 flex-1"
              >
                <Text className="text-xs text-text2 dark:text-textOnDark2">
                  {formatQuantity(locale, cartCountMilli, 'piece')}
                </Text>
                <Text className="text-lg font-bold text-ink dark:text-white">
                  {formatMoney(locale, totalDue)}
                </Text>
              </Pressable>
              <Button
                label={
                  cart.length === 0
                    ? t('pos.pay')
                    : `${t('pos.pay')} · ${formatMoney(locale, totalDue)}`
                }
                onPress={() => (cart.length === 0 ? setCartOpen(true) : setCartOpen(true))}
                disabled={false}
              />
            </View>
          )}
        </View>

        {wide ? (
          <View className="w-[380px] border-l border-line bg-white dark:border-lineDark dark:bg-surfaceDark-1">
            <ScrollView
              contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
              keyboardShouldPersistTaps="handled"
            >
              {cartPanel}
            </ScrollView>
          </View>
        ) : null}
      </View>

      <Sheet visible={!wide && cartOpen} title={t('pos.title')} onClose={() => setCartOpen(false)}>
        {cartPanel}
      </Sheet>

      <Sheet visible={heldOpen} title={t('pos.heldTickets')} onClose={() => setHeldOpen(false)}>
        {data.heldTickets.length === 0 ? (
          <Text className="text-sm text-text2 dark:text-textOnDark2">{t('pos.heldEmpty')}</Text>
        ) : (
          data.heldTickets.map((ticket) => (
            <Pressable
              key={ticket.id}
              accessibilityRole="button"
              onPress={() => onResume(ticket)}
              className="flex-row items-center justify-between rounded-control border border-line p-3 active:bg-blue-50 dark:border-lineDark dark:active:bg-surfaceDark-2"
            >
              <View>
                <Text className="text-sm font-semibold text-ink dark:text-white">
                  {formatCasablancaDateTime(ticket.createdAt)}
                </Text>
                <Text className="text-xs text-text2 dark:text-textOnDark2">
                  {ticket.lines.length} {t('table.items').toLowerCase()}
                </Text>
              </View>
              <Text className="text-sm font-semibold text-blue-600 dark:text-linkOnDark">
                {t('pos.resume')}
              </Text>
            </Pressable>
          ))
        )}
      </Sheet>

      <Sheet visible={paymentOpen} title={t('pos.pay')} onClose={() => setPaymentOpen(false)}>
        <Text className="text-3xl font-bold text-ink dark:text-white">
          {formatMoney(locale, totalDue)}
        </Text>
        <ChoiceGroup
          label={t('pos.paymentMethod')}
          value={paymentMethod}
          options={paymentMethods}
          onChange={(method) => {
            setPaymentMethod(method)
            if (method === 'credit' && customerId === undefined) {
              setError(t('pos.creditRequiresCustomer'))
            } else if (method !== 'credit') {
              setError(undefined)
            }
          }}
          labelFor={(method) => t(paymentMethodKeys[method])}
        />
        {paymentMethod === 'credit' ? (
          <Text className="text-xs text-amberText dark:text-amber-200">
            {selectedCustomer === undefined
              ? t('pos.creditRequiresCustomer')
              : `${selectedCustomer.name} · ${t('customers.creditLimit')}: ${formatMoney(locale, selectedCustomer.creditLimit)}`}
          </Text>
        ) : null}
        {paymentMethod === 'cash' ? (
          <>
            <View className="flex-row flex-wrap gap-2">
              {quickCash.map((amount) => (
                <Pressable
                  key={amount}
                  accessibilityRole="button"
                  onPress={() => setCashReceivedText(String(amount / 100).replace('.', ','))}
                  className="min-h-11 justify-center rounded-control border border-line bg-mist px-4 active:bg-blue-50 dark:border-lineDark dark:bg-surfaceDark-2"
                >
                  <Text className="text-sm font-semibold text-ink dark:text-white">
                    {formatMoney(locale, centimes(amount))}
                  </Text>
                </Pressable>
              ))}
            </View>
            <TextField
              label={t('pos.cashReceived')}
              value={cashReceivedText}
              onChangeText={setCashReceivedText}
              keyboardType="decimal-pad"
            />
            <View className="flex-row items-center justify-between rounded-control bg-emerald-50 px-3 py-3 dark:bg-emerald-950">
              <Text className="text-sm font-semibold text-emerald-800 dark:text-emerald-100">
                {t('pos.changeDue')}
              </Text>
              <Text className="text-lg font-bold text-emerald-900 dark:text-emerald-50">
                {formatMoney(locale, changeDue)}
              </Text>
            </View>
          </>
        ) : null}
        {selectedCustomer !== undefined ? (
          <Text className="text-xs text-text2 dark:text-textOnDark2">
            {t('pos.customer')}: {selectedCustomer.name}
          </Text>
        ) : null}
        {error === undefined ? null : (
          <Text className="rounded-control bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-100">
            {error}
          </Text>
        )}
        <Button label={t('pos.completeSale')} onPress={submitSale} fullWidth />
      </Sheet>

      <Sheet visible={receipt !== null} title={t('pos.saleDone')} onClose={() => setReceipt(null)}>
        {receipt === null ? null : (
          <>
            <View className="items-center py-2">
              <CheckCircle2 size={40} color="#047857" />
              <Text className="mt-2 text-xl font-bold text-ink dark:text-white">
                {formatMoney(locale, receipt.sale.total)}
              </Text>
              <Text className="mt-1 text-sm text-text2 dark:text-textOnDark2">
                {t('sales.ref')} {receipt.sale.ref}
                {receipt.invoice === undefined ? '' : ` · ${receipt.invoice.number}`}
              </Text>
            </View>
            {receipt.sale.paymentMethod === 'cash' && receipt.cashReceived !== undefined ? (
              <View className="flex-row justify-between rounded-control bg-mist px-3 py-2 dark:bg-surfaceDark-2">
                <Text className="text-sm text-text2 dark:text-textOnDark2">
                  {t('pos.changeDue')}
                </Text>
                <Text className="text-sm font-bold text-ink dark:text-white">
                  {formatMoney(
                    locale,
                    centimes(
                      Math.max(0, Number(receipt.cashReceived) - Number(receipt.sale.total)),
                    ),
                  )}
                </Text>
              </View>
            ) : null}
            <Button
              label={t('pos.shareWhatsApp')}
              variant="secondary"
              onPress={shareReceipt}
              icon={<CreditCard size={16} color="#0E1330" />}
              fullWidth
            />
            <Button label={t('pos.newSale')} onPress={() => setReceipt(null)} fullWidth />
          </>
        )}
      </Sheet>

      <Sheet
        visible={cashOpen}
        title={lastClosed === undefined ? t('pos.title') : t('pos.sessionSummary')}
        onClose={() => setCashOpen(false)}
      >
        {lastClosed !== undefined ? (
          <View className="gap-2">
            <View className="flex-row justify-between">
              <Text className="text-sm text-text2 dark:text-textOnDark2">
                {t('pos.expectedCash')}
              </Text>
              <Text className="text-sm font-semibold text-ink dark:text-white">
                {formatMoney(locale, lastClosed.expectedCash ?? centimes(0))}
              </Text>
            </View>
            <View className="flex-row justify-between">
              <Text className="text-sm text-text2 dark:text-textOnDark2">
                {t('pos.countedCash')}
              </Text>
              <Text className="text-sm font-semibold text-ink dark:text-white">
                {formatMoney(locale, lastClosed.countedCash ?? centimes(0))}
              </Text>
            </View>
            <View className="flex-row justify-between rounded-control bg-mist px-3 py-2 dark:bg-surfaceDark-2">
              <Text className="text-sm font-semibold text-ink dark:text-white">
                {t('pos.difference')}
              </Text>
              <Text className="text-sm font-bold text-ink dark:text-white">
                {formatMoney(locale, lastClosed.difference ?? centimes(0))}
              </Text>
            </View>
            <Button label={t('common.close')} onPress={() => setCashOpen(false)} fullWidth />
          </View>
        ) : session === undefined ? (
          <>
            <Text className="text-sm text-text2 dark:text-textOnDark2">
              {t('pos.registerClosed')}
            </Text>
            <TextField
              label={`${t('pos.openingFloat')} (DH)`}
              value={cashAmountText}
              onChangeText={setCashAmountText}
              keyboardType="decimal-pad"
              placeholder="500,00"
            />
            <Button
              label={t('pos.openSession')}
              onPress={() => {
                if (openCashSession(moneyValue(cashAmountText))) {
                  setCashAmountText('')
                  setCashOpen(false)
                }
              }}
              fullWidth
            />
          </>
        ) : (
          <>
            <View className="rounded-control bg-blue-50 p-3 dark:bg-blue-950">
              <Text className="text-xs text-blue-700 dark:text-blue-100">
                {t('pos.expectedCash')}
              </Text>
              <Text className="mt-1 text-2xl font-bold text-ink dark:text-white">
                {formatMoney(locale, expectedCash(session))}
              </Text>
              <Text className="mt-1 text-xs text-text2 dark:text-textOnDark2">
                {t('pos.openingFloat')}: {formatMoney(locale, session.openingFloat)} ·{' '}
                {t('pos.totalSales')}: {formatMoney(locale, session.salesTotal)}
              </Text>
            </View>
            <TextField
              label={`${t('pos.cashIn')} / ${t('pos.cashOut')} (DH)`}
              value={cashAmountText}
              onChangeText={setCashAmountText}
              keyboardType="decimal-pad"
              placeholder="0,00"
            />
            <View className="flex-row gap-2">
              <View className="flex-1">
                <Button
                  label={t('pos.cashIn')}
                  variant="secondary"
                  onPress={() => {
                    const amount = moneyValue(cashAmountText)
                    if (amount > 0) cashMovement('in', amount)
                    setCashAmountText('')
                  }}
                  fullWidth
                />
              </View>
              <View className="flex-1">
                <Button
                  label={t('pos.cashOut')}
                  variant="secondary"
                  onPress={() => {
                    const amount = moneyValue(cashAmountText)
                    if (amount > 0) cashMovement('out', amount)
                    setCashAmountText('')
                  }}
                  fullWidth
                />
              </View>
            </View>
            <TextField
              label={`${t('pos.countedCash')} (DH)`}
              value={countedText}
              onChangeText={setCountedText}
              keyboardType="decimal-pad"
              placeholder="0,00"
            />
            <Button
              label={t('pos.closeSession')}
              onPress={() => {
                const closed = closeCashSession(moneyValue(countedText))
                if (closed !== undefined) {
                  setLastClosed(closed)
                  setCountedText('')
                }
              }}
              fullWidth
            />
            <Text className="text-xs text-text2 dark:text-textOnDark2">
              {t('common.localOnly')}
            </Text>
          </>
        )}
      </Sheet>
    </View>
  )
}
