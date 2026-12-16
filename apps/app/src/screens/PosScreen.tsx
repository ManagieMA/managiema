import {
  CheckCircle2,
  Minus,
  Plus,
  Receipt,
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
  Sheet,
  StatusBadge,
  TextField,
} from '@managie/ui'
import { openWhatsApp } from '../lib/export'
import { paymentMethodKeys } from '../lib/format'
import { successFeedback, tapFeedback } from '../lib/haptics'
import { useThemeColors } from '../lib/theme'
import { useDarkMode } from '../state/appearance'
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
  readonly customerPhone?: string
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
  const dark = useDarkMode()
  const colors = useThemeColors()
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
    tapFeedback()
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
    tapFeedback()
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
    successFeedback()
    setReceipt({
      sale: result.sale,
      ...(result.invoice === undefined ? {} : { invoice: result.invoice }),
      ...(paymentMethod === 'cash' ? { cashReceived } : {}),
      ...(selectedCustomer?.phone === undefined ? {} : { customerPhone: selectedCustomer.phone }),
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
    const phone = receipt.customerPhone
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
        <View className="flex-row items-center gap-2.5">
          <View className="h-9 w-9 items-center justify-center rounded-tile bg-blue-50 dark:bg-surfaceDark-2">
            <Receipt size={17} color={colors.brand} />
          </View>
          <View>
            <Text className="text-lg font-bold text-ink dark:text-textOnDark">
              {t('pos.ticket')}
            </Text>
            <Text className="text-xs text-textMuted dark:text-textOnDark2">
              {formatQuantity(locale, cartCountMilli, 'piece')}
            </Text>
          </View>
        </View>
        {cart.length > 0 ? (
          <IconButton
            label={t('pos.clear')}
            icon={<Trash2 size={17} color={colors.danger} />}
            onPress={clearCart}
          />
        ) : null}
      </View>

      <View className="gap-1.5">
        <Text className="text-sm font-semibold text-ink dark:text-textOnDark">
          {t('pos.customer')}
        </Text>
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
            className={`min-h-10 justify-center rounded-pill border px-3.5 py-2 ${customerId === undefined ? 'border-blue-500 bg-blue-500' : 'border-line bg-mist dark:border-lineDark dark:bg-surfaceDark-2'}`}
          >
            <Text
              className={`text-xs font-semibold ${customerId === undefined ? 'text-white' : 'text-ink dark:text-textOnDark'}`}
            >
              {t('pos.walkIn')}
            </Text>
          </Pressable>
          {data.customers.map((customer) => (
            <Pressable
              key={customer.id}
              accessibilityRole="button"
              onPress={() => setCustomerId(customer.id)}
              className={`min-h-10 justify-center rounded-pill border px-3.5 py-2 ${customer.id === customerId ? 'border-blue-500 bg-blue-500' : 'border-line bg-mist dark:border-lineDark dark:bg-surfaceDark-2'}`}
            >
              <Text
                className={`text-xs font-semibold ${customer.id === customerId ? 'text-white' : 'text-ink dark:text-textOnDark'}`}
              >
                {customer.name}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      {cartDraft.length === 0 ? (
        <View className="items-center rounded-tile border border-dashed border-line bg-white px-4 py-8 dark:border-lineDark dark:bg-surfaceDark-2">
          <View className="h-12 w-12 items-center justify-center rounded-pill bg-blue-50 dark:bg-surfaceDark-3">
            <ShoppingCart size={22} color={colors.brand} />
          </View>
          <Text className="mt-2 text-sm font-semibold text-ink dark:text-textOnDark">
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
                className="rounded-control border border-line bg-mist p-3 dark:border-lineDark dark:bg-surfaceDark-2"
              >
                <View className="flex-row items-start justify-between gap-2">
                  <View className="min-w-0 flex-1">
                    <Text className="text-sm font-semibold text-ink dark:text-textOnDark">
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
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('common.delete')}
                    onPress={() => setQuantity(line.product.id, 0)}
                    className="h-9 w-9 items-center justify-center rounded-pill bg-white active:bg-red-50 dark:bg-surfaceDark-1 dark:active:bg-surfaceDark-3"
                  >
                    <X size={15} color={colors.danger} />
                  </Pressable>
                </View>
                <View className="mt-2 flex-row items-center justify-between gap-2">
                  <View className="flex-row items-center gap-1.5">
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="-"
                      onPress={() => {
                        tapFeedback()
                        setQuantity(
                          line.product.id,
                          Math.max(0, line.quantityMilli - (isWeight ? 500 : 1000)),
                        )
                      }}
                      className="h-9 w-9 items-center justify-center rounded-pill border border-line bg-white active:bg-blue-50 dark:border-lineDark dark:bg-surfaceDark-1 dark:active:bg-surfaceDark-3"
                    >
                      <Minus size={15} color={colors.icon} />
                    </Pressable>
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
                        placeholderTextColor={dark ? '#8A94B0' : '#6B7090'}
                        className="min-h-9 w-20 rounded-control border border-line bg-white px-2 text-center text-sm text-ink dark:border-lineDark dark:bg-surfaceDark-1 dark:text-textOnDark"
                      />
                    ) : (
                      <Text className="min-w-11 text-center text-sm font-bold text-ink dark:text-textOnDark">
                        {formatQuantity(locale, line.quantityMilli, line.product.unit)}
                      </Text>
                    )}
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="+"
                      onPress={() => {
                        tapFeedback()
                        setQuantity(line.product.id, line.quantityMilli + (isWeight ? 500 : 1000))
                      }}
                      className="h-9 w-9 items-center justify-center rounded-pill border border-line bg-white active:bg-blue-50 dark:border-lineDark dark:bg-surfaceDark-1 dark:active:bg-surfaceDark-3"
                    >
                      <Plus size={15} color={colors.icon} />
                    </Pressable>
                  </View>
                  <Text className="text-sm font-bold text-ink dark:text-textOnDark">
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

      <View className="gap-1.5 rounded-tile bg-mist p-4 dark:bg-surfaceDark-2">
        <View className="flex-row justify-between">
          <Text className="text-sm text-text2 dark:text-textOnDark2">{t('pos.subtotal')}</Text>
          <Text className="text-sm text-ink dark:text-textOnDark">
            {formatMoney(locale, documentTotals.totalNet)}
          </Text>
        </View>
        <View className="flex-row justify-between">
          <Text className="text-sm text-text2 dark:text-textOnDark2">{t('pos.tva')}</Text>
          <Text className="text-sm text-ink dark:text-textOnDark">
            {formatMoney(locale, documentTotals.totalTax)}
          </Text>
        </View>
        {Number(discount) > 0 ? (
          <View className="flex-row justify-between">
            <Text className="text-sm text-text2 dark:text-textOnDark2">{t('pos.discount')}</Text>
            <Text className="text-sm text-ink dark:text-textOnDark">
              -{formatMoney(locale, discount)}
            </Text>
          </View>
        ) : null}
        <View className="mt-1 flex-row justify-between border-t border-dashed border-line pt-3 dark:border-lineDark">
          <Text className="text-base font-bold text-ink dark:text-textOnDark">
            {t('pos.total')}
          </Text>
          <Text className="text-base font-bold text-ink dark:text-textOnDark">
            {formatMoney(locale, totalDue)}
          </Text>
        </View>
      </View>

      {error === undefined ? null : (
        <Text className="rounded-control bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-200">
          {error}
        </Text>
      )}
      {notice === undefined ? null : (
        <Text className="rounded-control bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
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
            label={
              cart.length === 0
                ? t('pos.pay')
                : `${t('pos.pay')} · ${formatMoney(locale, totalDue)}`
            }
            onPress={openPayment}
            disabled={cart.length === 0}
            fullWidth
          />
        </View>
      </View>
    </View>
  )

  return (
    <View className="flex-1 bg-mist dark:bg-surfaceDark-0">
      <View className="px-4 pt-4">
        <PageHeader
          title={t('pos.title')}
          overline={t('pos.overline')}
          action={
            <View className="flex-row flex-wrap items-center gap-2">
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setLastClosed(undefined)
                  setCashOpen(true)
                }}
                className="min-h-11 flex-row items-center gap-2 rounded-pill border border-line bg-white px-3.5 dark:border-lineDark dark:bg-surfaceDark-1"
              >
                <View
                  className={`h-2 w-2 rounded-pill ${session === undefined ? 'bg-amber-500' : 'bg-emerald-500'}`}
                />
                <Wallet size={16} color={colors.brand} />
                <Text className="text-xs font-semibold text-ink dark:text-textOnDark">
                  {session === undefined ? t('pos.registerClosed') : t('pos.registerOpen')}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => setHeldOpen(true)}
                className="min-h-11 flex-row items-center gap-2 rounded-pill border border-line bg-white px-3.5 dark:border-lineDark dark:bg-surfaceDark-1"
              >
                <RotateCcw size={16} color={colors.brand} />
                <Text className="text-xs font-semibold text-ink dark:text-textOnDark">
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
              <Search size={17} color={colors.muted} />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder={t('pos.searchProduct')}
                placeholderTextColor={dark ? '#8A94B0' : '#6B7090'}
                accessibilityLabel={t('pos.searchProduct')}
                className="min-h-12 flex-1 bg-transparent text-sm text-ink dark:text-textOnDark"
              />
              <ScanLine size={19} color={colors.brand} />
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
                    className="min-h-24 justify-between rounded-tile border border-line bg-white p-3 shadow-tinted active:bg-blue-50 dark:border-lineDark dark:bg-surfaceDark-1 dark:shadow-none dark:active:bg-surfaceDark-2"
                  >
                    <View>
                      <Text
                        numberOfLines={2}
                        className="text-sm font-semibold text-ink dark:text-textOnDark"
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
                <Text className="text-lg font-bold text-ink dark:text-textOnDark">
                  {formatMoney(locale, totalDue)}
                </Text>
              </Pressable>
              <Button
                label={
                  cart.length === 0
                    ? t('pos.pay')
                    : `${t('pos.pay')} · ${formatMoney(locale, totalDue)}`
                }
                onPress={() => {
                  if (cart.length === 0) setCartOpen(true)
                  else openPayment()
                }}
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

      <Sheet visible={!wide && cartOpen} title={t('pos.ticket')} onClose={() => setCartOpen(false)}>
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
                <Text className="text-sm font-semibold text-ink dark:text-textOnDark">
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
        <View className="rounded-tile bg-blue-500 p-4 dark:bg-blue-600">
          <Text className="text-xs font-semibold uppercase tracking-wide text-blue-100">
            {t('pos.total')}
          </Text>
          <Text className="mt-1 text-3xl font-bold text-white">
            {formatMoney(locale, totalDue)}
          </Text>
        </View>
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
                  onPress={() => {
                    tapFeedback()
                    setCashReceivedText(String(amount / 100).replace('.', ','))
                  }}
                  className="min-h-11 justify-center rounded-control border border-line bg-mist px-4 active:bg-blue-50 dark:border-lineDark dark:bg-surfaceDark-2 dark:active:bg-surfaceDark-3"
                >
                  <Text className="text-sm font-semibold text-ink dark:text-textOnDark">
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
              <Text className="text-sm font-semibold text-emerald-800 dark:text-emerald-200">
                {t('pos.changeDue')}
              </Text>
              <Text className="text-lg font-bold text-emerald-900 dark:text-emerald-100">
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
          <Text className="rounded-control bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-200">
            {error}
          </Text>
        )}
        <Button label={t('pos.completeSale')} onPress={submitSale} fullWidth />
      </Sheet>

      <Sheet visible={receipt !== null} title={t('pos.saleDone')} onClose={() => setReceipt(null)}>
        {receipt === null ? null : (
          <>
            <View className="items-center py-1">
              <View className="h-12 w-12 items-center justify-center rounded-pill bg-emerald-50 dark:bg-emerald-950">
                <CheckCircle2 size={28} color={colors.success} />
              </View>
              <Text className="mt-3 text-2xl font-bold text-ink dark:text-textOnDark">
                {formatMoney(locale, receipt.sale.total)}
              </Text>
              <Text className="mt-1 text-sm text-text2 dark:text-textOnDark2">
                {t('sales.ref')} {receipt.sale.ref}
                {receipt.invoice === undefined ? '' : ` · ${receipt.invoice.number}`}
              </Text>
            </View>
            <View className="rounded-tile border border-dashed border-line bg-mist p-4 dark:border-lineDark dark:bg-surfaceDark-2">
              <Text className="text-xs font-bold uppercase tracking-wide text-textMuted dark:text-textOnDark2">
                {data.business.name || 'managie.ma'}
              </Text>
              <Text className="mt-0.5 text-xs text-text2 dark:text-textOnDark2">
                {formatCasablancaDateTime(receipt.sale.at)}
              </Text>
              <View className="mt-3 gap-2 border-t border-dashed border-line pt-3 dark:border-lineDark">
                {receipt.sale.lines.map((line, index) => {
                  const product = data.products.find((item) => item.id === line.productId)
                  return (
                    <View
                      key={`${line.productId}-${index}`}
                      className="flex-row items-start justify-between gap-3"
                    >
                      <View className="min-w-0 flex-1">
                        <Text className="text-sm text-ink dark:text-textOnDark">
                          {product?.nameFr ?? line.productId}
                        </Text>
                        <Text className="text-xs text-text2 dark:text-textOnDark2">
                          {formatQuantity(locale, line.quantityMilli, product?.unit ?? 'piece')} ×{' '}
                          {formatMoney(locale, line.unitPrice)}
                        </Text>
                      </View>
                      <Text className="text-sm font-semibold text-ink dark:text-textOnDark">
                        {formatMoney(
                          locale,
                          centimes(
                            Math.round((Number(line.unitPrice) * line.quantityMilli) / 1000),
                          ),
                        )}
                      </Text>
                    </View>
                  )
                })}
              </View>
              <View className="mt-3 flex-row justify-between border-t border-dashed border-line pt-3 dark:border-lineDark">
                <Text className="text-base font-bold text-ink dark:text-textOnDark">
                  {t('pos.total')}
                </Text>
                <Text className="text-base font-bold text-ink dark:text-textOnDark">
                  {formatMoney(locale, receipt.sale.total)}
                </Text>
              </View>
              {receipt.sale.paymentMethod === 'cash' && receipt.cashReceived !== undefined ? (
                <View className="mt-2 flex-row justify-between">
                  <Text className="text-sm text-text2 dark:text-textOnDark2">
                    {t('pos.changeDue')}
                  </Text>
                  <Text className="text-sm font-bold text-ink dark:text-textOnDark">
                    {formatMoney(
                      locale,
                      centimes(
                        Math.max(0, Number(receipt.cashReceived) - Number(receipt.sale.total)),
                      ),
                    )}
                  </Text>
                </View>
              ) : null}
            </View>
            <Button
              label={t('pos.shareWhatsApp')}
              variant="secondary"
              onPress={shareReceipt}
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
            <View className="rounded-tile border border-line bg-mist p-4 dark:border-lineDark dark:bg-surfaceDark-2">
              <View className="flex-row justify-between">
                <Text className="text-sm text-text2 dark:text-textOnDark2">
                  {t('pos.expectedCash')}
                </Text>
                <Text className="text-sm font-semibold text-ink dark:text-textOnDark">
                  {formatMoney(locale, lastClosed.expectedCash ?? centimes(0))}
                </Text>
              </View>
              <View className="mt-2 flex-row justify-between">
                <Text className="text-sm text-text2 dark:text-textOnDark2">
                  {t('pos.countedCash')}
                </Text>
                <Text className="text-sm font-semibold text-ink dark:text-textOnDark">
                  {formatMoney(locale, lastClosed.countedCash ?? centimes(0))}
                </Text>
              </View>
              <View className="mt-3 flex-row items-center justify-between border-t border-dashed border-line pt-3 dark:border-lineDark">
                <Text className="text-base font-bold text-ink dark:text-textOnDark">
                  {t('pos.difference')}
                </Text>
                <Text
                  className={`text-base font-bold ${
                    Number(lastClosed.difference ?? centimes(0)) === 0
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : 'text-amberText dark:text-amber-200'
                  }`}
                >
                  {formatMoney(locale, lastClosed.difference ?? centimes(0))}
                </Text>
              </View>
            </View>
            <Button label={t('common.close')} onPress={() => setCashOpen(false)} fullWidth />
          </View>
        ) : session === undefined ? (
          <>
            <View className="items-center rounded-tile border border-dashed border-line bg-mist px-4 py-5 dark:border-lineDark dark:bg-surfaceDark-2">
              <View className="h-12 w-12 items-center justify-center rounded-pill bg-blue-50 dark:bg-surfaceDark-3">
                <Wallet size={22} color={colors.brand} />
              </View>
              <Text className="mt-2 text-sm font-semibold text-ink dark:text-textOnDark">
                {t('pos.registerClosed')}
              </Text>
              <Text className="mt-1 text-center text-xs text-text2 dark:text-textOnDark2">
                {t('pos.openingFloat')}
              </Text>
            </View>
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
                  successFeedback()
                  setCashAmountText('')
                  setCashOpen(false)
                }
              }}
              fullWidth
            />
          </>
        ) : (
          <>
            <View className="rounded-tile bg-blue-500 p-4 dark:bg-blue-600">
              <Text className="text-xs font-semibold uppercase tracking-wide text-blue-100">
                {t('pos.expectedCash')}
              </Text>
              <Text className="mt-1 text-3xl font-bold text-white">
                {formatMoney(locale, expectedCash(session))}
              </Text>
              <View className="mt-3 flex-row flex-wrap gap-x-4 gap-y-1 border-t border-white/20 pt-3">
                <Text className="text-xs text-blue-100">
                  {t('pos.openingFloat')}: {formatMoney(locale, session.openingFloat)}
                </Text>
                <Text className="text-xs text-blue-100">
                  {t('pos.totalSales')}: {formatMoney(locale, session.salesTotal)}
                </Text>
              </View>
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
                    if (amount > 0) {
                      cashMovement('in', amount)
                      tapFeedback()
                    }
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
                    if (amount > 0) {
                      cashMovement('out', amount)
                      tapFeedback()
                    }
                    setCashAmountText('')
                  }}
                  fullWidth
                />
              </View>
            </View>
            <View className="border-t border-dashed border-line pt-3 dark:border-lineDark">
              <TextField
                label={`${t('pos.countedCash')} (DH)`}
                value={countedText}
                onChangeText={setCountedText}
                keyboardType="decimal-pad"
                placeholder="0,00"
              />
            </View>
            <Button
              label={t('pos.closeSession')}
              onPress={() => {
                const closed = closeCashSession(moneyValue(countedText))
                if (closed !== undefined) {
                  successFeedback()
                  setLastClosed(closed)
                  setCountedText('')
                }
              }}
              fullWidth
            />
            <Text className="text-center text-xs text-text2 dark:text-textOnDark2">
              {t('common.localOnly')}
            </Text>
          </>
        )}
      </Sheet>
    </View>
  )
}
