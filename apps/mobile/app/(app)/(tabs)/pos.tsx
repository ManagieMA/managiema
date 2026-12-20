import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { CameraView, useCameraPermissions } from 'expo-camera'
import * as Crypto from 'expo-crypto'
import * as Haptics from 'expo-haptics'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Minus, Plus, Receipt, ScanBarcode, Share2, Star, Trash2, Wallet } from 'lucide-react-native'
import { Modal, Pressable, Share, StyleSheet, Switch, View } from 'react-native'
import { centimes, computeDocument, createClientId, type TaxMode } from '@managie/domain'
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
import { errorMessage, methodLabel, moneyToInput, parseMoneyInput, parseQtyInput, qtyToInput, todayIsoDate } from '@/lib/format'
import { activeTaxRateBasisPoints } from '@/lib/tax'
import { heldTicketsKey, queueSale } from '@/lib/offline'
import { useI18n } from '@/state/i18n'
import { useOutbox } from '@/state/outbox'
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
  | { kind: 'sale'; detail: SaleDetail; payUrl?: string | null }
  | { kind: 'offline'; total: number; lines: CartLine[]; customerId: string | null; payUrl?: string | null }

const PAY_BASE62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
let cachedPayBase: string | null = null

/** 22 base62 chars (~131 bits) from expo-crypto CSPRNG, unbiased rejection sampling. */
function generatePayToken(): string {
  const bytes = Crypto.getRandomBytes(22)
  let out = ''
  for (let i = 0; i < bytes.length; i += 1) {
    let b = bytes[i] ?? 0
    while (b >= 248) b = Crypto.getRandomBytes(1)[0] ?? 0
    out += PAY_BASE62[b % 62]
  }
  return out
}

async function resolvePayBase(): Promise<string | null> {
  if (cachedPayBase) return cachedPayBase
  try {
    const cfg = unwrap(await api.GET('/v1/pay-config'))
    cachedPayBase = cfg.pay_url.replace(/\/$/, '')
    return cachedPayBase
  } catch {
    return null
  }
}

const METHODS = ['cash', 'card', 'cheque', 'transfer', 'mobile_wallet', 'bill_of_exchange', 'credit'] as const

interface ResolvedTender {
  method: string
  amount: number
}

interface TenderResolution {
  payments: ResolvedTender[]
  tendered: number
  credit: number
  change: number
  invalid: boolean
  nonCashTendered: number
}

/** Resolve non-credit tenders first, then compute the credit shortfall exactly once. */
function resolveTenders(tenders: Tender[], total: number): TenderResolution {
  let remaining = total
  const payments: ResolvedTender[] = []
  let invalid = false
  let nonCashTendered = 0
  for (const tender of tenders) {
    if (tender.method === 'credit') continue
    const raw = tender.amount.trim()
    let amount = 0
    if (raw === '') {
      amount = Math.max(0, remaining)
    } else {
      const parsed = parseMoneyInput(raw)
      if (Number.isNaN(parsed) || parsed < 0) {
        invalid = true
        amount = 0
      } else {
        amount = parsed
      }
    }
    remaining -= amount
    if (tender.method !== 'cash') nonCashTendered += amount
    if (amount > 0) payments.push({ method: tender.method, amount })
  }
  const tendered = payments.reduce((sum, payment) => sum + payment.amount, 0)
  const credit = Math.max(0, total - tendered)
  if (credit > 0) payments.push({ method: 'credit', amount: credit })
  return {
    payments,
    tendered,
    credit,
    change: Math.max(0, tendered - total),
    invalid,
    nonCashTendered,
  }
}

export default function PosScreen() {
  const { t, money, qty, dateTime } = useI18n()
  const { business, businessId } = useSession()
  const { pending: pendingCommands, rejected: rejectedCommands, flush: flushOutboxNow, retry: retryRejectedNow } = useOutbox()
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
  const zReportQuery = useQuery({
    queryKey: ['cash', 'zreport', sessionQuery.data?.id],
    enabled: Boolean(sessionQuery.data?.id),
    queryFn: async () =>
      unwrap(await api.GET('/v1/cash/sessions/{id}/zreport', { params: { path: { id: sessionQuery.data!.id } } })),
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
  const [qtyDrafts, setQtyDrafts] = useState<Record<string, string>>({})
  const [held, setHeld] = useState<HeldTicket[]>([])
  const [receipt, setReceipt] = useState<ReceiptState | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [scanOpen, setScanOpen] = useState(false)
  const [scanError, setScanError] = useState<string | null>(null)
  const [permission, requestPermission] = useCameraPermissions()
  const [favorites, setFavorites] = useState<string[]>([])
  const scanLockRef = useRef(false)

  const [openDialog, setOpenDialog] = useState(false)
  const [openError, setOpenError] = useState<string | null>(null)
  const [openingFloat, setOpeningFloat] = useState('0')
  const [movementDialog, setMovementDialog] = useState<'in' | 'out' | null>(null)
  const [movementError, setMovementError] = useState<string | null>(null)
  const [movementAmount, setMovementAmount] = useState('')
  const [movementReason, setMovementReason] = useState('')
  const [closeDialog, setCloseDialog] = useState(false)
  const [closeError, setCloseError] = useState<string | null>(null)
  const [countedCash, setCountedCash] = useState('')
  const [closeNotes, setCloseNotes] = useState('')
  const [zReport, setZReport] = useState<ZReport | null>(null)
  const [cashBusy, setCashBusy] = useState(false)
  const expectedCash = zReportQuery.data?.expected_cash ?? 0
  const countedParsed = parseMoneyInput(countedCash)
  const liveDifference = countedCash.trim() !== '' && !Number.isNaN(countedParsed) ? countedParsed - expectedCash : null

  useEffect(() => {
    if (!businessId) {
      setFavorites([])
      return
    }
    void AsyncStorage.getItem(`managie.mobile.favorites.${businessId}`)
      .then((raw) => {
        if (!raw) return setFavorites([])
        try {
          const parsed: unknown = JSON.parse(raw)
          setFavorites(Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [])
        } catch {
          setFavorites([])
        }
      })
      .catch(() => undefined)
  }, [businessId])

  const toggleFavorite = useCallback(
    (productId: string) => {
      setFavorites((current) => {
        const next = current.includes(productId) ? current.filter((id) => id !== productId) : [...current, productId]
        if (businessId) void AsyncStorage.setItem(`managie.mobile.favorites.${businessId}`, JSON.stringify(next)).catch(() => undefined)
        return next
      })
    },
    [businessId],
  )

  const favoriteProducts = useMemo(
    () => favorites.map((id) => products.find((product) => product.id === id && product.active)).filter((product): product is Product => Boolean(product)),
    [favorites, products],
  )

  useEffect(() => {
    let active = true
    if (!businessId) {
      setHeld([])
      return () => {
        active = false
      }
    }
    void AsyncStorage.getItem(heldTicketsKey(businessId))
      .then((raw) => {
        if (!active) return
        if (!raw) {
          setHeld([])
          return
        }
        try {
          const parsed: unknown = JSON.parse(raw)
          setHeld(Array.isArray(parsed) ? (parsed as HeldTicket[]) : [])
        } catch {
          setHeld([])
        }
      })
      .catch(() => {
        if (active) setHeld([])
      })
    return () => {
      active = false
    }
  }, [businessId])

  const persistHeld = useCallback(
    (tickets: HeldTicket[]) => {
      setHeld(tickets)
      if (!businessId) return
      void AsyncStorage.setItem(heldTicketsKey(businessId), JSON.stringify(tickets)).catch(() => undefined)
    },
    [businessId],
  )

  const taxMode: TaxMode = business && !business.subject_to_tva ? 'exempt' : business?.default_tax_mode === 'ht' ? 'ht' : 'ttc'
  const taxDate = todayIsoDate()

  const computeTotals = useCallback(
    (lines: CartLine[]) => {
      if (lines.length === 0) return { net: 0, tax: 0, total: 0 }
      try {
        const result = computeDocument(
          lines.map((line, index) => ({
            id: String(index),
            unitPrice: centimes(Math.round(line.unitPrice)),
            quantityMilli: line.quantityMilli,
            taxRateBasisPoints: activeTaxRateBasisPoints(rates, line.taxRateId, taxDate),
            taxMode,
          })),
        )
        return { net: Number(result.totalNet), tax: Number(result.totalTax), total: Number(result.totalGross) }
      } catch {
        const total = lines.reduce((sum, line) => sum + Math.round((line.unitPrice * line.quantityMilli) / 1000), 0)
        return { net: total, tax: 0, total }
      }
    },
    [rates, taxDate, taxMode],
  )

  const totals = useMemo(() => computeTotals(cart), [cart, computeTotals])

  const tenderResolution = useMemo(() => resolveTenders(tenders, totals.total), [tenders, totals.total])
  const tendered = tenderResolution.tendered
  const change = tenderResolution.change
  const shortfall = tenderResolution.credit
  const needsCustomer = shortfall > 0
  const needsInvoice = createInvoice || shortfall > 0
  const creditRequiresCustomer = (needsCustomer || createInvoice) && !customerId
  const overpayWithoutCash = totals.total > 0 && tendered > totals.total && tenderResolution.nonCashTendered > totals.total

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

  const addProduct = useCallback(
    (product: Product, quantityMilli = 1000) => {
      if (!product.active) return
      const existing = cart.find((line) => line.productId === product.id)
      if (existing) {
        const draft = qtyDrafts[existing.key]
        const parsedDraft = draft === undefined ? Number.NaN : parseQtyInput(draft)
        const baseQty = Number.isNaN(parsedDraft) ? existing.quantityMilli : parsedDraft
        setCart((current) =>
          current.map((line) => (line.key === existing.key ? { ...line, quantityMilli: baseQty + quantityMilli } : line)),
        )
        setQtyDrafts((current) => {
          if (!(existing.key in current)) return current
          const next = { ...current }
          delete next[existing.key]
          return next
        })
        return
      }
      setCart((current) => [
        ...current,
        {
          key: `line-${createClientId()}`,
          productId: product.id,
          name: product.name,
          unitPrice: product.sell_price,
          quantityMilli,
          taxRateId: product.tax_rate_id,
          unit: product.unit,
        },
      ])
    },
    [cart, qtyDrafts],
  )

  const clearQtyDraft = (key: string) => {
    setQtyDrafts((current) => {
      if (!(key in current)) return current
      const next = { ...current }
      delete next[key]
      return next
    })
  }

  const setQty = (key: string, quantityMilli: number) => {
    setCart((current) => current.map((line) => (line.key === key ? { ...line, quantityMilli: Math.max(0, quantityMilli) } : line)))
    clearQtyDraft(key)
  }

  const commitQtyDraft = (line: CartLine) => {
    const draft = qtyDrafts[line.key]
    if (draft === undefined) return
    if (draft.trim() === '') {
      clearQtyDraft(line.key)
      return
    }
    const parsed = parseQtyInput(draft)
    if (Number.isNaN(parsed) || parsed <= 0) {
      setError(t('common.invalidValue'))
      return
    }
    setCart((current) => current.map((item) => (item.key === line.key ? { ...item, quantityMilli: parsed } : item)))
    clearQtyDraft(line.key)
  }

  const removeLine = (key: string) => {
    setCart((current) => current.filter((line) => line.key !== key))
    clearQtyDraft(key)
  }

  const resolveDraftCart = (): CartLine[] | null => {
    if (Object.keys(qtyDrafts).length === 0) return cart
    const next: CartLine[] = []
    for (const line of cart) {
      const draft = qtyDrafts[line.key]
      if (draft === undefined) {
        next.push(line)
        continue
      }
      const parsed = parseQtyInput(draft)
      if (Number.isNaN(parsed) || parsed <= 0) return null
      next.push({ ...line, quantityMilli: parsed })
    }
    return next
  }

  const resetSale = () => {
    setCart([])
    setQtyDrafts({})
    setCustomerId('')
    setNote('')
    setCreateInvoice(false)
    setDueDays('30')
    setTenders([{ method: 'cash', amount: '' }])
    setError(null)
  }

  const holdTicket = () => {
    if (cart.length === 0) return
    const lines = resolveDraftCart()
    if (!lines) {
      setError(t('common.invalidValue'))
      return
    }
    const ticket: HeldTicket = {
      id: `ticket-${createClientId()}`,
      at: new Date().toISOString(),
      lines,
      customerId: customerId || null,
      note,
    }
    persistHeld([...held, ticket])
    resetSale()
  }

  const resumeTicket = (ticket: HeldTicket) => {
    setCart(ticket.lines)
    setQtyDrafts({})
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
    const lines = resolveDraftCart()
    if (!lines) {
      setError(t('common.invalidValue'))
      return
    }
    if (lines.some((line) => line.quantityMilli <= 0)) {
      setError(t('pos.errorPayment'))
      return
    }
    const submitTotals = computeTotals(lines)
    const resolution = resolveTenders(tenders, submitTotals.total)
    if (resolution.invalid) {
      setError(t('common.invalidValue'))
      return
    }
    if (submitTotals.total > 0 && resolution.tendered > submitTotals.total && resolution.nonCashTendered > submitTotals.total) {
      setError(t('common.invalidValue'))
      return
    }
    if ((resolution.credit > 0 || createInvoice) && !customerId) {
      setError(t('pos.creditRequiresCustomer'))
      return
    }
    const dueParsed = Number.parseInt(dueDays.trim(), 10)
    const due_days = Number.isFinite(dueParsed) ? Math.min(365, Math.max(0, dueParsed)) : 30
    // Credit sale: token is generated on the device so the shared receipt can carry the pay link offline.
    let payToken: string | null = null
    let payUrl: string | null = null
    if (resolution.credit > 0) {
      payToken = generatePayToken()
      const base = await resolvePayBase()
      if (base) payUrl = `${base}/p/${payToken}`
    }
    const payload = {
      customer_id: customerId || null,
      lines: lines.map((line) => ({ product_id: line.productId, quantity_milli: line.quantityMilli, unit_price: line.unitPrice })),
      payments: resolution.payments.filter((payment) => payment.amount > 0),
      note: note.trim() || null,
      create_invoice: createInvoice || resolution.credit > 0,
      due_days,
      ...(payToken ? { pay_token: payToken } : {}),
    }
    setCart(lines)
    setQtyDrafts({})
    setSubmitting(true)
    try {
      const detail = unwrap(await api.POST('/v1/sales', { body: payload }))
      setReceipt({ kind: 'sale', detail, ...(payUrl ? { payUrl } : {}) })
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      resetSale()
      await queryClient.invalidateQueries()
    } catch (err) {
      if (!isApiError(err) || err.status === 0) {
        try {
          await queueSale(payload, businessId)
          setReceipt({ kind: 'offline', total: submitTotals.total, lines, customerId: customerId || null, ...(payUrl ? { payUrl } : {}) })
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)
          resetSale()
          void flushOutboxNow()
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
    setOpenError(null)
    try {
      const value = openingFloat.trim() === '' ? 0 : parseMoneyInput(openingFloat)
      unwrap(await api.POST('/v1/cash/sessions', { body: { opening_float: Number.isNaN(value) ? 0 : value } }))
      await queryClient.invalidateQueries({ queryKey: ['cash'] })
      setOpenDialog(false)
      setOpeningFloat('0')
    } catch (err) {
      setOpenError(errorMessage(t, err))
    } finally {
      setCashBusy(false)
    }
  }

  const addMovement = async () => {
    if (!movementDialog) return
    setCashBusy(true)
    setMovementError(null)
    try {
      const amount = parseMoneyInput(movementAmount)
      if (Number.isNaN(amount) || amount <= 0) {
        setMovementError(t('common.invalidValue'))
        return
      }
      unwrap(await api.POST('/v1/cash/movements', { body: { kind: movementDialog, amount, reason: movementReason.trim() || null } }))
      await queryClient.invalidateQueries({ queryKey: ['cash'] })
      setMovementDialog(null)
      setMovementAmount('')
      setMovementReason('')
    } catch (err) {
      setMovementError(errorMessage(t, err))
    } finally {
      setCashBusy(false)
    }
  }

  const closeRegister = async () => {
    setCashBusy(true)
    setCloseError(null)
    try {
      const counted = parseMoneyInput(countedCash)
      if (Number.isNaN(counted) || counted < 0) {
        setCloseError(t('common.invalidValue'))
        return
      }
      const report = unwrap(await api.POST('/v1/cash/sessions/close', { body: { counted_cash: counted, notes: closeNotes.trim() || null } }))
      setZReport(report)
      setCloseDialog(false)
      setCountedCash('')
      setCloseNotes('')
      await queryClient.invalidateQueries({ queryKey: ['cash'] })
    } catch (err) {
      setCloseError(errorMessage(t, err))
    } finally {
      setCashBusy(false)
    }
  }

  const receiptText = (() => {
    if (!receipt) return ''
    const payLine = (due: number) => (receipt.payUrl && due > 0 ? [`${t('print.payLink')}: ${receipt.payUrl}`] : [])
    if (receipt.kind === 'offline') {
      // Offline: receipt.tendered is not stored; the queued payment payload decides credit, so show the link when the token exists.
      return [
        business?.name ?? 'managie.ma',
        t('pos.saleDone'),
        ...receipt.lines.map((line) => `${line.name} x${qtyToInput(line.quantityMilli)} = ${money(Math.round((line.unitPrice * line.quantityMilli) / 1000))}`),
        `${t('pos.total')}: ${money(receipt.total)}`,
        ...(receipt.payUrl ? [`${t('print.payLink')}: ${receipt.payUrl}`] : []),
      ].join('\n')
    }
    const detail = receipt.detail
    const due = Math.max(0, detail.sale.total - detail.sale.paid)
    return [
      business?.name ?? 'managie.ma',
      `${t('sales.ref')}: ${detail.sale.ref_}`,
      ...detail.lines.map((line) => `${line.name} x${qtyToInput(line.quantity_milli)} = ${money(line.gross)}`),
      `${t('pos.total')}: ${money(detail.sale.total)}`,
      due > 0 ? `${t('pos.credit')}: ${money(due)}` : '',
      ...payLine(due),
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

  const openScanner = async () => {
    setScanError(null)
    if (!permission?.granted) {
      const result = await requestPermission()
      if (!result.granted) {
        setError(t('pos.scanPermission'))
        return
      }
    }
    scanLockRef.current = false
    setScanOpen(true)
  }

  const handleBarcode = (data: string) => {
    if (scanLockRef.current || !data) return
    scanLockRef.current = true
    const code = data.trim().toLowerCase()
    const product = products.find(
      (item) => item.active && (item.barcodes.some((barcode) => barcode.toLowerCase() === code) || item.sku.toLowerCase() === code),
    )
    if (!product) {
      setScanError(t('pos.scanNotFound'))
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
      setTimeout(() => {
        scanLockRef.current = false
      }, 1200)
      return
    }
    addProduct(product)
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
    setScanError(null)
    setScanOpen(false)
  }

  return (
    <Page
      title={t('pos.title')}
      subtitle={openSession ? `${t('pos.registerOpen')} · ${dateTime(openSession.opened_at)}` : t('pos.registerClosed')}
      overline={t('pos.overline')}
    >
      {error ? <InlineAlert tone="danger">{error}</InlineAlert> : null}
      {pendingCommands > 0 ? <InlineAlert tone="info">{t('shell.pendingCommands', { count: pendingCommands })}</InlineAlert> : null}
      {rejectedCommands.length > 0 ? (
        <InlineAlert
          tone="danger"
          action={<Button label={t('common.retry')} variant="secondary" size="sm" onPress={() => void retryRejectedNow()} />}
        >
          {rejectedCommands[0]?.message
            ? `${t('shell.rejectedCount', { count: rejectedCommands.length })} — ${rejectedCommands[0].message}`
            : t('shell.rejectedCount', { count: rejectedCommands.length })}
        </InlineAlert>
      ) : null}

      <Card>
        <SectionTitle
          title={t('pos.title')}
          action={<Badge label={openSession ? t('pos.registerOpen') : t('pos.registerClosed')} tone={openSession ? 'success' : 'warning'} icon={<Wallet size={12} color={openSession ? colors.success : colors.warning} />} />}
        />
        {openSession ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Button
              label={t('pos.cashIn')}
              variant="secondary"
              size="sm"
              onPress={() => {
                setMovementError(null)
                setMovementDialog('in')
              }}
            />
            <Button
              label={t('pos.cashOut')}
              variant="secondary"
              size="sm"
              onPress={() => {
                setMovementError(null)
                setMovementDialog('out')
              }}
            />
            <Button
              label={t('pos.closeRegister')}
              variant="secondary"
              size="sm"
              onPress={() => {
                setCountedCash('')
                setCloseError(null)
                void queryClient.invalidateQueries({ queryKey: ['cash'] })
                setCloseDialog(true)
              }}
            />
            <Badge label={`${t('table.opening')} ${money(openSession.opening_float)}`} tone="neutral" />
          </View>
        ) : (
          <Button
            label={t('pos.openRegister')}
            onPress={() => {
              setOpenError(null)
              setOpenDialog(true)
            }}
            fullWidth
          />
        )}
      </Card>

      <Card>
        <SectionTitle
          title={t('pos.addProduct')}
          action={
            <Button label={t('pos.scan')} variant="secondary" size="sm" icon={<ScanBarcode size={15} color={colors.text} />} onPress={() => void openScanner()} />
          }
        />
        {favoriteProducts.length > 0 ? (
          <View style={{ gap: 6 }}>
            <Txt variant="label">{t('pos.favorites')}</Txt>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {favoriteProducts.map((product) => (
                <Pressable
                  key={product.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${product.name} ${money(product.sell_price)}`}
                  onPress={() => {
                    addProduct(product)
                    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
                  }}
                  android_ripple={{ color: colors.border }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    paddingHorizontal: 12,
                    paddingVertical: 9,
                    borderRadius: 999,
                    borderWidth: 1,
                    borderColor: colors.border,
                    backgroundColor: colors.surfaceAlt,
                  }}
                >
                  <Star size={13} color={colors.warning} fill={colors.warning} />
                  <Txt size={13} weight="700" numberOfLines={1}>
                    {product.name}
                  </Txt>
                  <Txt size={12} mono>
                    {money(product.sell_price)}
                  </Txt>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}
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
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <IconButton
                      label={t('pos.favorites')}
                      icon={<Star size={17} color={favorites.includes(product.id) ? colors.warning : colors.textMuted} fill={favorites.includes(product.id) ? colors.warning : 'transparent'} />}
                      onPress={() => toggleFavorite(product.id)}
                    />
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
                    value={qtyDrafts[line.key] ?? qtyToInput(line.quantityMilli)}
                    onChangeText={(value) => setQtyDrafts((current) => ({ ...current, [line.key]: value }))}
                    onBlur={() => commitQtyDraft(line)}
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
                    disabled={submitting}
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
              ) : (
                <Txt variant="tiny">
                  {t('pos.credit')}: {money(shortfall)}
                </Txt>
              )}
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
          {overpayWithoutCash ? <InlineAlert tone="danger">{t('common.invalidValue')}</InlineAlert> : null}
        </View>

        <TextField label={t('documents.notes')} value={note} onChangeText={setNote} maxLength={200} />

        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Txt variant="label">{t('documents.facture')}</Txt>
            <Txt variant="tiny">{t('settings.invoicePrefix')}</Txt>
          </View>
          <Switch
            value={needsInvoice}
            disabled={shortfall > 0 || submitting}
            onValueChange={setCreateInvoice}
            trackColor={{ false: colors.border, true: colors.primary }}
            thumbColor={colors.surface}
          />
        </View>
        {needsInvoice ? (
          <TextField
            label={t('pos.dueDays')}
            value={dueDays}
            onChangeText={setDueDays}
            keyboardType="number-pad"
            maxLength={3}
          />
        ) : null}

        {creditRequiresCustomer ? (
          <Txt variant="tiny" color={colors.danger}>
            {t('pos.creditRequiresCustomer')}
          </Txt>
        ) : null}

        <Button
          label={`${t('pos.completeSale')} · ${money(totals.total)}`}
          onPress={() => void submitSale()}
          loading={submitting}
          disabled={cart.length === 0 || creditRequiresCustomer}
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
        {openError ? <InlineAlert tone="danger">{openError}</InlineAlert> : null}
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
        {movementError ? <InlineAlert tone="danger">{movementError}</InlineAlert> : null}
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
        {closeError ? <InlineAlert tone="danger">{closeError}</InlineAlert> : null}
        <KeyValueRow label={t('cash.expected')} value={money(expectedCash)} strong />
        {liveDifference !== null ? <KeyValueRow label={t('cash.difference')} value={money(liveDifference)} strong /> : null}
        <TextField
          label={`${t('pos.countedCash')} (DH)`}
          value={countedCash}
          onChangeText={setCountedCash}
          keyboardType="decimal-pad"
          autoFocus
        />
        <Button label={t('pos.fillExpected')} variant="secondary" size="sm" onPress={() => setCountedCash(moneyToInput(expectedCash))} />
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

      <Modal visible={scanOpen} animationType="slide" onRequestClose={() => setScanOpen(false)}>
        <View style={{ flex: 1, backgroundColor: '#000' }}>
          {scanOpen ? (
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39', 'qr'] }}
              onBarcodeScanned={(event) => handleBarcode(event.data)}
            />
          ) : null}
          <View style={{ position: 'absolute', top: 0, left: 0, right: 0, padding: spacing[4], flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <Button label={t('common.close')} variant="secondary" size="sm" onPress={() => setScanOpen(false)} />
            <Button label={t('pos.scan')} variant="secondary" size="sm" onPress={() => { scanLockRef.current = false; setScanError(null) }} />
          </View>
          <View style={{ position: 'absolute', left: 0, right: 0, bottom: spacing[6], alignItems: 'center', gap: 8, paddingHorizontal: spacing[4] }}>
            <Txt size={13} weight="600" color="#FFFFFF" center>
              {scanError ?? t('pos.scanHint')}
            </Txt>
          </View>
        </View>
      </Modal>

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
            {receipt.payUrl ? (
              <InlineAlert tone="info">
                {t('print.payLink')}: {receipt.payUrl}
              </InlineAlert>
            ) : null}
          </View>
        ) : null}
      </Dialog>
    </Page>
  )
}
