import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Banknote,
  CreditCard,
  FileText,
  Landmark,
  Minus,
  Pause,
  Plus,
  Printer,
  Receipt,
  ScanBarcode,
  Trash2,
  Wallet,
} from 'lucide-react'
import { centimes, computeDocument, type TaxMode } from '@managie/domain'
import { isApiError, unwrap, type Schemas } from '@managie/api-client'
import { Badge, Button, Card, Dialog, EmptyState, Field, IconButton, InlineAlert, Input, Select, Skeleton, Textarea, useToast } from '@managie/ui-web'
import { api, fetchApiBlob } from '@/lib/api'
import { errorMessage, methodLabel, moneyToInput, parseMoneyInput, parseQtyInput, qtyToInput, todayIsoDate, whatsappLink } from '@/lib/format'
import { activeTaxRateBasisPoints } from '@/lib/tax'
import { useI18n } from '@/lib/i18n'
import { queueSale } from '@/lib/offline'
import { buildPrintHtml, escapeHtml, getBrandLogoDataUrl, getBusinessLogoDataUrl, openBlob, printHtml } from '@/lib/print'
import { generatePayToken, getPayLink, parsePrintSettings, resolveActiveProfile, savePayLink, type PrinterProfile } from '@/lib/print-settings'
import { getPayConfig, layoutForTicket, printLayout, ticketDataFromSale, ticketText } from '@/lib/ticket-print'
import type { PaperWidthMm, ReceiptLayout } from '@managie/receipt'
import { useSession } from '@/lib/session'

type Product = Schemas['Product']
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

interface OfflineReceipt {
  kind: 'offline'
  at: string
  total: number
  net: number
  tax: number
  tendered: number
  change: number
  payments: { method: string; amount: number }[]
  lines: { name: string; quantityMilli: number; unitPrice: number; taxBp: number; net: number; tax: number }[]
  customerId: string | null
  note: string | null
  payUrl?: string | null
  reprint?: boolean
}

type ReceiptState = { kind: 'sale'; detail: SaleDetail; at: string; note: string | null; customerId: string | null; payUrl?: string | null; reprint?: boolean } | OfflineReceipt

const METHODS = [
  { id: 'cash', icon: Banknote },
  { id: 'card', icon: CreditCard },
  { id: 'cheque', icon: FileText },
  { id: 'transfer', icon: Landmark },
  { id: 'mobile_wallet', icon: Wallet },
  { id: 'bill_of_exchange', icon: FileText },
  { id: 'credit', icon: Receipt },
] as const

function heldKey(businessId: string | null | undefined): string {
  return `managie.heldTickets.${businessId ?? 'none'}`
}

function loadHeld(businessId: string | null | undefined): HeldTicket[] {
  try {
    const raw = window.localStorage.getItem(heldKey(businessId))
    if (!raw) return []
    const parsed = JSON.parse(raw) as HeldTicket[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function saveHeld(businessId: string | null | undefined, tickets: HeldTicket[]) {
  try {
    window.localStorage.setItem(heldKey(businessId), JSON.stringify(tickets))
  } catch {
    // quota or private mode
  }
}

/** Quantity field keeping the raw draft while typing; commits on blur/Enter. */
function QtyInput({ value, label, onCommit }: { value: number; label: string; onCommit: (quantityMilli: number) => void }) {
  const [draft, setDraft] = useState(() => qtyToInput(value))
  useEffect(() => {
    setDraft(qtyToInput(value))
  }, [value])
  const commit = () => {
    const raw = draft.trim()
    if (raw === '') {
      setDraft(qtyToInput(value))
      return
    }
    const parsed = parseQtyInput(raw)
    if (Number.isNaN(parsed) || parsed <= 0) {
      setDraft(qtyToInput(value))
      return
    }
    if (parsed !== value) onCommit(parsed)
    setDraft(qtyToInput(parsed))
  }
  return (
    <input
      className="qty-input"
      aria-label={label}
      inputMode="decimal"
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          commit()
          event.currentTarget.blur()
        }
      }}
    />
  )
}

export function PosPage() {
  const { t, locale, money, qty, dateTime } = useI18n()
  const { business, user } = useSession()
  const toast = useToast()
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

  const products = useMemo(() => productsQuery.data ?? [], [productsQuery.data])
  const customers = useMemo(() => customersQuery.data ?? [], [customersQuery.data])
  const rates = useMemo<TaxRateRow[]>(() => ratesQuery.data ?? [], [ratesQuery.data])
  const openSession = sessionQuery.data ?? null

  const [search, setSearch] = useState('')
  const [scan, setScan] = useState('')
  const [cart, setCart] = useState<CartLine[]>([])
  const [customerId, setCustomerId] = useState<string>('')
  const [note, setNote] = useState('')
  const [createInvoice, setCreateInvoice] = useState(false)
  const [dueDays, setDueDays] = useState('30')
  const [tenders, setTenders] = useState<Tender[]>([{ method: 'cash', amount: '' }])
  const [held, setHeld] = useState<HeldTicket[]>(() => loadHeld(business?.id))
  const [receipt, setReceipt] = useState<ReceiptState | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Cash register dialogs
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
  const scanRef = useRef<HTMLInputElement>(null)
  const expectedCash = zReportQuery.data?.expected_cash ?? 0
  const countedParsed = parseMoneyInput(countedCash)
  const liveDifference = countedCash.trim() !== '' && !Number.isNaN(countedParsed) ? countedParsed - expectedCash : null

  const taxMode: TaxMode = business && !business.subject_to_tva ? 'exempt' : business?.default_tax_mode === 'ht' ? 'ht' : 'ttc'

  const taxDate = todayIsoDate()

  const totals = useMemo(() => {
    if (cart.length === 0) return { net: 0, tax: 0, total: 0 }
    try {
      const result = computeDocument(
        cart.map((line, index) => ({
          id: String(index),
          unitPrice: centimes(Math.round(line.unitPrice)),
          quantityMilli: line.quantityMilli,
          taxRateBasisPoints: activeTaxRateBasisPoints(rates, line.taxRateId, taxDate),
          taxMode,
        })),
      )
      return { net: Number(result.totalNet), tax: Number(result.totalTax), total: Number(result.totalGross) }
    } catch {
      const total = cart.reduce((sum, line) => sum + Math.round((line.unitPrice * line.quantityMilli) / 1000), 0)
      return { net: total, tax: 0, total }
    }
  }, [cart, rates, taxDate, taxMode])

  // Resolve tenders in one sequential pass: non-credit amounts first, then the credit shortfall.
  const tenderResolution = useMemo(() => {
    let remaining = totals.total
    const payments: { method: string; amount: number }[] = []
    let invalid = false
    const nonCreditTenders = tenders.filter((tender) => tender.method !== 'credit')
    for (const tender of nonCreditTenders) {
      const raw = tender.amount.trim()
      let amount: number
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
      if (amount > 0) payments.push({ method: tender.method, amount })
    }
    const tendered = payments.reduce((sum, payment) => sum + payment.amount, 0)
    const credit = Math.max(0, totals.total - tendered)
    if (credit > 0) payments.push({ method: 'credit', amount: credit })
    const change = Math.max(0, tendered - totals.total)
    const hasCash = nonCreditTenders.some((tender) => tender.method === 'cash')
    const overpayWithoutCash = tendered > totals.total && !hasCash
    return { payments, tendered, credit, change, invalid, overpayWithoutCash }
  }, [tenders, totals.total])

  const { change } = tenderResolution
  const needsCustomer = tenderResolution.credit > 0

  const filteredProducts = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return products
      .filter((product) => product.active)
      .filter((product) => !needle || product.name.toLowerCase().includes(needle) || product.sku.toLowerCase().includes(needle) || product.barcodes.some((code) => code.toLowerCase().includes(needle)))
  }, [products, search])

  const addProduct = useCallback(
    (product: Product, quantityMilli = 1000) => {
      if (!product.active) return
      setCart((current) => {
        const existing = current.find((line) => line.productId === product.id)
        if (existing) {
          return current.map((line) => (line.productId === product.id ? { ...line, quantityMilli: line.quantityMilli + quantityMilli } : line))
        }
        return [
          ...current,
          { key: `${product.id}-${Date.now()}`, productId: product.id, name: product.name, unitPrice: product.sell_price, quantityMilli, taxRateId: product.tax_rate_id, unit: product.unit },
        ]
      })
    },
    [],
  )

  const setQty = (key: string, quantityMilli: number) => {
    setCart((current) => current.map((line) => (line.key === key ? { ...line, quantityMilli: Math.max(0, quantityMilli) } : line)))
  }

  const removeLine = (key: string) => setCart((current) => current.filter((line) => line.key !== key))

  const onScan = async (raw: string) => {
    const code = raw.trim()
    if (!code) return
    const needle = code.toLowerCase()
    const found = products.find((product) => product.barcodes.some((b) => b.toLowerCase() === needle) || product.sku.toLowerCase() === needle || product.name.toLowerCase() === needle)
    if (found) {
      addProduct(found)
      setScan('')
      return
    }
    try {
      const product = unwrap(await api.GET('/v1/products/barcode/{code}', { params: { path: { code } } }))
      addProduct(product)
      setScan('')
    } catch {
      toast.error(t('pos.emptyProducts'))
    }
  }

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
    const ticket: HeldTicket = { id: crypto.randomUUID(), at: new Date().toISOString(), lines: cart, customerId: customerId || null, note }
    const next = [...held, ticket]
    setHeld(next)
    saveHeld(business?.id, next)
    resetSale()
    toast.info(t('pos.ticketHeld'))
  }

  const resumeTicket = (ticket: HeldTicket) => {
    setCart(ticket.lines)
    setCustomerId(ticket.customerId ?? '')
    setNote(ticket.note)
    const next = held.filter((item) => item.id !== ticket.id)
    setHeld(next)
    saveHeld(business?.id, next)
  }

  const removeHeld = (id: string) => {
    const next = held.filter((item) => item.id !== id)
    setHeld(next)
    saveHeld(business?.id, next)
  }

  const settings = useMemo(() => parsePrintSettings(business?.print_settings), [business?.print_settings])

  const deadlineKey = (days: number): string | null => {
    try {
      const d = new Date(Date.now() + Math.max(1, days) * 86_400_000)
      return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
    } catch {
      return null
    }
  }

  /** Wrap an offline ticket into the sale-detail shape so the shared receipt IR can render it. */
  const pseudoDetail = (r: OfflineReceipt): SaleDetail =>
    ({
      sale: {
        id: `offline-${r.at}`,
        ref_: 'HORS-LIGNE',
        at: r.at,
        customer_id: r.customerId,
        subtotal: r.net,
        tax: r.tax,
        total: r.total,
        paid: r.tendered,
        change_due: r.change,
        payment_method: r.payments[0]?.method ?? 'cash',
      },
      lines: r.lines.map((line) => ({
        name: line.name,
        quantity_milli: line.quantityMilli,
        unit_price: line.unitPrice,
        tax_bp: line.taxBp,
        net: line.net,
        tax: line.tax,
        gross: Math.round((line.unitPrice * line.quantityMilli) / 1000),
      })),
      payments: r.payments,
      invoice_id: null,
      invoice_number: null,
    }) as unknown as SaleDetail

  const buildLayoutForReceipt = async (r: ReceiptState, opts: { reprint?: boolean; profile?: PrinterProfile | null } = {}): Promise<ReceiptLayout | null> => {
    if (!business) return null
    const logoUrl = await getBusinessLogoDataUrl(business.id)
    const isSale = r.kind === 'sale'
    const detail = isSale ? r.detail : pseudoDetail(r)
    const customer = customers.find((c) => c.id === (isSale ? (r.detail.sale.customer_id ?? '') : (r.customerId ?? ''))) ?? null
    const due = Math.max(0, detail.sale.total - detail.sale.paid)
    const stored = isSale ? getPayLink(business.id, detail.sale.id) : null
    const payUrl = isSale ? (r.payUrl ?? stored?.url ?? null) : (r.payUrl ?? null)
    const data = ticketDataFromSale(detail, business, {
      logoDataUrl: logoUrl,
      cashierName: user?.name ?? null,
      customerName: customer?.name ?? null,
      amountDue: due,
      payUrl,
      deadline: due > 0 ? deadlineKey(business.pay_deadline_days ?? 30) : null,
      reprint: opts.reprint ?? Boolean(r.reprint),
      unitFor: (line) => products.find((p) => p.name === line.name)?.unit ?? null,
    })
    return layoutForTicket(data, settings, 'ticket', opts.profile?.paperWidth)
  }

  /** Print through the active profile (raster on desktop thermal, OS dialog otherwise). Never throws. */
  const printReceipt = async (r: ReceiptState, opts: { reprint?: boolean } = {}): Promise<void> => {
    if (!business) return
    try {
      const profile = resolveActiveProfile(settings, business.id)
      const layout = await buildLayoutForReceipt(r, { ...opts, profile })
      if (!layout) return
      const detail = r.kind === 'sale' ? r.detail : pseudoDetail(r)
      const hasCash = detail.payments.some((p) => p.method === 'cash')
      await printLayout(layout, { profile, paperWidth: profile?.paperWidth ?? layout.paperWidth, openDrawer: settings.autoDrawer && hasCash })
    } catch (err) {
      toast.error(t('pos.printFailed'))
      setError(errorMessage(t, err))
    }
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
    if (tenderResolution.invalid) {
      setError(t('common.invalidValue'))
      return
    }
    if (tenderResolution.overpayWithoutCash) {
      setError(t('pos.errorPayment'))
      return
    }
    if ((needsCustomer || createInvoice) && !customerId) {
      setError(t('pos.creditRequiresCustomer'))
      return
    }
    const dueParsed = Number.parseInt(dueDays.trim(), 10)
    const due_days = Number.isFinite(dueParsed) ? Math.min(365, Math.max(0, dueParsed)) : 30
    const clientId = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : undefined
    const saleAt = new Date().toISOString()
    // Credit sale: generate the pay token on the register so the ticket can print the QR offline.
    let payToken: string | null = null
    let payUrl: string | null = null
    if (tenderResolution.credit > 0) {
      payToken = generatePayToken()
      try {
        const cfg = await getPayConfig()
        payUrl = `${cfg.pay_url}/p/${payToken}`
      } catch {
        payUrl = null
      }
    }
    const payload = {
      ...(clientId ? { id: clientId } : {}),
      customer_id: customerId || null,
      lines: cart.map((line) => ({ product_id: line.productId, quantity_milli: line.quantityMilli, unit_price: line.unitPrice })),
      payments: tenderResolution.payments,
      note: note.trim() || null,
      create_invoice: createInvoice || tenderResolution.credit > 0,
      due_days,
      at: saleAt,
      ...(payToken ? { pay_token: payToken } : {}),
    }
    setSubmitting(true)
    try {
      const detail = unwrap(await api.POST('/v1/sales', { body: payload }))
      if (payToken && payUrl && business) savePayLink(business.id, detail.sale.id, { token: payToken, url: payUrl })
      const nextReceipt: ReceiptState = { kind: 'sale', detail, at: new Date().toISOString(), note: note.trim() || null, customerId: customerId || null, ...(payUrl ? { payUrl } : {}) }
      setReceipt(nextReceipt)
      resetSale()
      await queryClient.invalidateQueries()
      if (settings.autoPrint === 'always') void printReceipt(nextReceipt)
    } catch (err) {
      if (isApiError(err) && err.status === 0) {
        try {
          await queueSale(payload)
          const now = new Date().toISOString()
          // Recompute line tax splits for the offline ticket from the current cart.
          const offlineLines = cart.map((line) => {
            const bp = activeTaxRateBasisPoints(rates, line.taxRateId, taxDate)
            const gross = Math.round((line.unitPrice * line.quantityMilli) / 1000)
            let net = gross
            let tax = 0
            if (taxMode !== 'exempt' && bp > 0) {
              if (taxMode === 'ttc') {
                net = Math.round((gross * 10_000) / (10_000 + bp))
                tax = gross - net
              } else {
                tax = Math.round((gross * bp) / 10_000)
              }
            }
            return { name: line.name, quantityMilli: line.quantityMilli, unitPrice: line.unitPrice, taxBp: taxMode === 'exempt' ? 0 : bp, net, tax }
          })
          const offlineReceipt: ReceiptState = {
            kind: 'offline',
            at: now,
            total: totals.total,
            net: totals.net,
            tax: totals.tax,
            tendered: tenderResolution.tendered,
            change: tenderResolution.change,
            payments: tenderResolution.payments,
            lines: offlineLines,
            customerId: customerId || null,
            note: note.trim() || null,
            ...(payUrl ? { payUrl } : {}),
          }
          setReceipt(offlineReceipt)
          resetSale()
          toast.info(t('pos.saleQueuedOffline'))
          if (settings.autoPrint === 'always') void printReceipt(offlineReceipt)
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

  // ---- Cash register actions ----
  const openRegister = async () => {
    setOpenError(null)
    setCashBusy(true)
    try {
      const value = openingFloat.trim() === '' ? 0 : parseMoneyInput(openingFloat)
      if (Number.isNaN(value) || value < 0) {
        setOpenError(t('common.invalidValue'))
        return
      }
      await api.POST('/v1/cash/sessions', { body: { opening_float: value } })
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
    setMovementError(null)
    const amount = parseMoneyInput(movementAmount)
    if (Number.isNaN(amount) || amount <= 0) {
      setMovementError(t('common.invalidValue'))
      return
    }
    setCashBusy(true)
    try {
      await api.POST('/v1/cash/movements', { body: { kind: movementDialog, amount, reason: movementReason.trim() || null } })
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
    setCloseError(null)
    const counted = parseMoneyInput(countedCash)
    if (Number.isNaN(counted) || counted < 0) {
      setCloseError(t('common.invalidValue'))
      return
    }
    setCashBusy(true)
    try {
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

  const openInvoicePdf = async (invoiceId: string) => {
    try {
      const blob = await fetchApiBlob(`/v1/documents/${invoiceId}/pdf`)
      openBlob(blob, `facture-${invoiceId}.pdf`)
    } catch (err) {
      toast.error(errorMessage(t, err))
    }
  }

  const shareReceipt = (text: string, phone: string | null) => {
    if (phone) window.open(whatsappLink(phone, text), '_blank', 'noopener,noreferrer')
    else void navigator.clipboard?.writeText(text).then(() => toast.success(t('common.copy'))).catch(() => undefined)
  }

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'F2') {
        event.preventDefault()
        scanRef.current?.focus()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  const receiptCustomerId = receipt ? (receipt.kind === 'sale' ? receipt.detail.sale.customer_id ?? null : receipt.customerId) : null
  const receiptCustomer = receiptCustomerId ? customers.find((c) => c.id === receiptCustomerId) ?? null : null

  const receiptText = (() => {
    if (!receipt) return ''
    const isSale = receipt.kind === 'sale'
    const detail = isSale ? receipt.detail : pseudoDetail(receipt)
    const width = settings.templates.ticket
    const effectiveWidth: PaperWidthMm = width === 'compact' ? 58 : width === 'detaille' ? 148 : 80
    const due = Math.max(0, detail.sale.total - detail.sale.paid)
    const stored = isSale && business ? getPayLink(business.id, detail.sale.id) : null
    const payUrl = isSale ? (receipt.payUrl ?? stored?.url ?? null) : (receipt.payUrl ?? null)
    const data = ticketDataFromSale(detail, business, {
      cashierName: user?.name ?? null,
      customerName: receiptCustomer?.name ?? null,
      amountDue: due,
      payUrl,
      deadline: due > 0 ? deadlineKey(business?.pay_deadline_days ?? 30) : null,
      reprint: Boolean(receipt.reprint),
    })
    return ticketText(layoutForTicket(data, settings, 'ticket', effectiveWidth))
  })()

  const printTicket = async () => {
    if (!receipt) return
    await printReceipt(receipt)
  }

  const reprintTicket = async () => {
    if (!receipt || receipt.kind !== 'sale') return
    try {
      await api.POST('/v1/sales/{id}/reprint', {
        params: { path: { id: receipt.detail.sale.id } },
        body: { format: 'raster', template: settings.templates.ticket },
      })
    } catch {
      // The audit call must never block a reprint; the sale dialog stays usable.
    }
    const next: ReceiptState = { ...receipt, reprint: true }
    setReceipt(next)
    await printReceipt(next, { reprint: true })
  }

  const ensurePayLink = async () => {
    if (!receipt || receipt.kind !== 'sale' || !business) return
    try {
      const res = unwrap(await api.POST('/v1/sales/{id}/pay-link', { params: { path: { id: receipt.detail.sale.id } } }))
      savePayLink(business.id, receipt.detail.sale.id, { token: res.token, url: res.url })
      setReceipt({ ...receipt, payUrl: res.url })
      toast.success(t('pos.payLinkReady'))
    } catch (err) {
      toast.error(errorMessage(t, err))
    }
  }

  const printZ = async () => {
    if (!zReport) return
    const logoUrl = (await getBusinessLogoDataUrl(business?.id)) ?? (await getBrandLogoDataUrl())
    const methodRows = zReport.by_method
      .map(
        (m) =>
          `<tr><td>${escapeHtml(methodLabel(t, m.method))}</td><td class="right">${escapeHtml(String(m.count))}</td><td class="right mono">${escapeHtml(money(m.amount))}</td></tr>`,
      )
      .join('')
    const bodyHtml = `
      <div class="doc-meta">
        <span>${escapeHtml(t('cash.session'))}</span>
        <span>${escapeHtml(dateTime(zReport.session.closed_at ?? zReport.session.opened_at))}</span>
      </div>
      <div class="doc-meta">
        <span>${escapeHtml(t('cash.open'))}: ${escapeHtml(dateTime(zReport.session.opened_at))}</span>
        <span>${zReport.session.closed_at ? `${escapeHtml(t('cash.closed'))}: ${escapeHtml(dateTime(zReport.session.closed_at))}` : ''}</span>
      </div>
      <hr class="doc-sep">
      <div class="row-total"><span>${escapeHtml(t('home.salesCount'))} (${zReport.sales_count})</span><span class="mono">${escapeHtml(money(zReport.sales_total))}</span></div>
      <div class="row-total"><span>${escapeHtml(t('reports.taxBase'))}</span><span class="mono">${escapeHtml(money(zReport.sales_net))}</span></div>
      <div class="row-total"><span>${escapeHtml(t('pos.tva'))}</span><span class="mono">${escapeHtml(money(zReport.sales_tax))}</span></div>
      <div class="row-total strong"><span>${escapeHtml(t('cash.salesTotal'))}</span><span class="mono">${escapeHtml(money(zReport.sales_total))}</span></div>
      <hr class="doc-sep">
      <table><thead><tr><th>${escapeHtml(t('table.method'))}</th><th class="right">${escapeHtml(t('table.count'))}</th><th class="right">${escapeHtml(t('table.amount'))}</th></tr></thead><tbody>${methodRows}</tbody></table>
      <hr class="doc-sep">
      <div class="row-total"><span>${escapeHtml(t('table.opening'))}</span><span class="mono">${escapeHtml(money(zReport.session.opening_float))}</span></div>
      <div class="row-total"><span>${escapeHtml(t('pos.cashIn'))}</span><span class="mono">${escapeHtml(money(zReport.cash_in))}</span></div>
      <div class="row-total"><span>${escapeHtml(t('pos.cashOut'))}</span><span class="mono">${escapeHtml(money(zReport.cash_out))}</span></div>
      <div class="row-total strong"><span>${escapeHtml(t('cash.expected'))}</span><span class="mono">${escapeHtml(money(zReport.expected_cash))}</span></div>
      <div class="row-total"><span>${escapeHtml(t('cash.counted'))}</span><span class="mono">${escapeHtml(money(zReport.session.counted_cash ?? 0))}</span></div>
      <div class="row-total strong"><span>${escapeHtml(t('cash.difference'))}</span><span class="mono">${escapeHtml(money(zReport.difference ?? 0))}</span></div>
    `
    try {
      const html = buildPrintHtml({
        title: t('cash.zReport'),
        business,
        logoUrl,
        widthMm: 80,
        bodyHtml,
        footerLabel: t('print.poweredBy'),
        direction: locale === 'ar' ? 'rtl' : 'ltr',
      })
      await printHtml(html)
    } catch (err) {
      toast.error(errorMessage(t, err))
    }
  }

  const loading = productsQuery.isLoading || customersQuery.isLoading

  return (
    <div className="page">
      <div className="row-between">
        <div>
          <p className="overline">{t('pos.overline')}</p>
          <h1 className="page-title">{t('pos.title')}</h1>
        </div>
        <div className="row">
          {openSession ? (
            <>
              <Badge tone="success" icon={<Wallet className="icon" aria-hidden="true" />}>
                {t('pos.registerOpen')} · {dateTime(openSession.opened_at)}
              </Badge>
              <Button variant="secondary" size="sm" onClick={() => { setMovementError(null); setMovementAmount(''); setMovementReason(''); setMovementDialog('in') }}>
                {t('pos.cashIn')}
              </Button>
              <Button variant="secondary" size="sm" onClick={() => { setMovementError(null); setMovementAmount(''); setMovementReason(''); setMovementDialog('out') }}>
                {t('pos.cashOut')}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setCountedCash('')
                  setCloseNotes('')
                  setCloseError(null)
                  void queryClient.invalidateQueries({ queryKey: ['cash'] })
                  setCloseDialog(true)
                }}
              >
                {t('pos.closeRegister')}
              </Button>
            </>
          ) : (
            <>
              <Badge tone="warning">{t('pos.registerClosed')}</Badge>
              <Button
                size="sm"
                onClick={() => {
                  setOpeningFloat('0')
                  setOpenError(null)
                  setOpenDialog(true)
                }}
              >
                {t('pos.openRegister')}
              </Button>
            </>
          )}
        </div>
      </div>

      {error ? <InlineAlert tone="danger">{error}</InlineAlert> : null}

      <div className="pos-grid">
        <div className="stack-lg">
          <Card>
            <div className="row" style={{ gap: 10 }}>
              <div className="search-input grow">
                <ScanBarcode className="icon" aria-hidden="true" />
                <Input
                  ref={scanRef}
                  value={scan}
                  onChange={(event) => setScan(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      void onScan(scan)
                    }
                  }}
                  placeholder={`${t('pos.scanBarcode')} (F2)`}
                  aria-label={t('pos.scanBarcode')}
                  autoFocus
                />
              </div>
              <div className="search-input grow">
                <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('pos.searchProduct')} aria-label={t('pos.searchProduct')} />
              </div>
            </div>
          </Card>

          <Card>
            {loading ? (
              <div className="pos-products">
                {Array.from({ length: 8 }).map((_, index) => (
                  <Skeleton key={index} className="h-24" />
                ))}
              </div>
            ) : filteredProducts.length === 0 ? (
              <EmptyState arch title={t('pos.emptyProducts')} description={t('products.noProductsHint')} />
            ) : (
              <div className="pos-products">
                {filteredProducts.map((product) => {
                  const inCart = cart.find((line) => line.productId === product.id)
                  return (
                    <button key={product.id} type="button" className="pos-tile" onClick={() => addProduct(product)} disabled={!product.active}>
                      <span className="pos-tile-name">{product.name}</span>
                      <span className="pos-tile-meta">
                        <span className="pos-tile-price">{money(product.sell_price)}</span>
                        {inCart ? (
                          <Badge tone="info">{qty(inCart.quantityMilli, product.unit)}</Badge>
                        ) : (
                          <span className="small muted mono">{product.sku || qty(0, product.unit).replace(/^0\s*/, '')}</span>
                        )}
                      </span>
                    </button>
                  )
                })}
              </div>
            )}
          </Card>
        </div>

        <Card className="pos-cart">
          <div className="row-between">
            <h2 className="section-title">{t('pos.ticket')}</h2>
            <div className="row">
              {cart.length > 0 ? (
                <IconButton label={t('pos.clear')} onClick={resetSale}>
                  <Trash2 className="icon" aria-hidden="true" />
                </IconButton>
              ) : null}
              <Button variant="secondary" size="sm" icon={<Pause className="icon" aria-hidden="true" />} onClick={holdTicket} disabled={cart.length === 0}>
                {t('pos.hold')}
              </Button>
            </div>
          </div>

          {cart.length === 0 ? (
            <p className="muted small" style={{ padding: '12px 0' }}>
              {t('pos.cartEmptyHint')}
            </p>
          ) : (
            <div className="cart-lines">
              {cart.map((line) => (
                <div className="cart-line" key={line.key}>
                  <div>
                    <p className="cart-line-name">{line.name}</p>
                    <p className="small muted">
                      {money(line.unitPrice)} · {qty(line.quantityMilli, line.unit)}
                    </p>
                  </div>
                  <div className="cart-line-controls">
                    <IconButton label={t('common.remove')} onClick={() => setQty(line.key, line.quantityMilli - (line.unit === 'kg' || line.unit === 'litre' ? 250 : 1000))}>
                      <Minus className="icon" aria-hidden="true" />
                    </IconButton>
                    <QtyInput value={line.quantityMilli} label={`${t('pos.quantity')} ${line.name}`} onCommit={(milli) => setQty(line.key, milli)} />
                    <IconButton label={t('common.add')} onClick={() => setQty(line.key, line.quantityMilli + (line.unit === 'kg' || line.unit === 'litre' ? 250 : 1000))}>
                      <Plus className="icon" aria-hidden="true" />
                    </IconButton>
                  </div>
                  <span className="small muted"> </span>
                  <div className="row" style={{ justifyContent: 'flex-end' }}>
                    <strong className="mono">{money(Math.round((line.unitPrice * line.quantityMilli) / 1000))}</strong>
                    <IconButton label={t('documents.removeLine')} onClick={() => removeLine(line.key)}>
                      <Trash2 className="icon" aria-hidden="true" />
                    </IconButton>
                  </div>
                </div>
              ))}
            </div>
          )}

          <Field label={t('pos.customer')} htmlFor="pos-customer">
            <Select id="pos-customer" value={customerId} onChange={(event) => setCustomerId(event.target.value)}>
              <option value="">{t('pos.walkIn')}</option>
              {customers.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.name}
                  {customer.balance > 0 ? ` · ${money(customer.balance)}` : ''}
                </option>
              ))}
            </Select>
          </Field>

          <div className="totals-box">
            <div className="summary-row">
              <span>{t('pos.subtotal')}</span>
              <span className="mono">{money(totals.net)}</span>
            </div>
            <div className="summary-row">
              <span>{t('pos.tva')}</span>
              <span className="mono">{money(totals.tax)}</span>
            </div>
            <div className="summary-row">
              <strong>{t('pos.total')}</strong>
              <strong className="summary-total">{money(totals.total)}</strong>
            </div>
          </div>

          <div className="stack" style={{ gap: 8 }}>
            <p className="field-label">{t('pos.paymentMethod')}</p>
            {tenders.map((tender, index) => (
              <div key={index} className="stack" style={{ gap: 6 }}>
                <div className="payment-methods">
                  {METHODS.map((method) => {
                    const Icon = method.icon
                    return (
                      <button
                        key={method.id}
                        type="button"
                        className="method-chip"
                        aria-pressed={tender.method === method.id}
                        onClick={() =>
                          setTenders((current) =>
                            current.map((item, i) => (i === index ? { ...item, method: method.id, amount: method.id === 'credit' ? '' : item.amount } : item)),
                          )
                        }
                      >
                        <Icon className="icon" aria-hidden="true" />
                        {methodLabel(t, method.id)}
                      </button>
                    )
                  })}
                </div>
                <div className="row" style={{ alignItems: 'flex-end', gap: 6 }}>
                  <Field label={`${methodLabel(t, tender.method)} — ${t('customers.amount')} (DH)`} htmlFor={`tender-${index}`} className="grow">
                    <Input
                      id={`tender-${index}`}
                      inputMode="decimal"
                      value={tender.amount}
                      placeholder={tender.method === 'credit' ? moneyToInput(tenderResolution.credit) : moneyToInput(totals.total)}
                      disabled={tender.method === 'credit'}
                      onChange={(event) => setTenders((current) => current.map((item, i) => (i === index ? { ...item, amount: event.target.value } : item)))}
                    />
                  </Field>
                  {tenders.length > 1 ? (
                    <IconButton label={t('common.remove')} onClick={() => setTenders((current) => current.filter((_, i) => i !== index))}>
                      <Trash2 className="icon" aria-hidden="true" />
                    </IconButton>
                  ) : null}
                </div>
              </div>
            ))}
            <div className="row">
              <button type="button" className="link-btn small" onClick={() => setTenders((current) => [...current, { method: 'card', amount: '' }])}>
                + {t('pos.pay')} ({t('common.add')})
              </button>
            </div>
            {change > 0 && tenders.some((tender) => tender.method === 'cash') ? (
              <div className="summary-row">
                <span>{t('pos.changeDue')}</span>
                <strong className="mono">{money(change)}</strong>
              </div>
            ) : null}
            {tenderResolution.credit > 0 && totals.total > 0 ? (
              <div className="summary-row" style={{ color: 'var(--m-warning)' }}>
                <span>{t('pos.credit')}</span>
                <strong className="mono">{money(tenderResolution.credit)}</strong>
              </div>
            ) : null}
            {tenderResolution.overpayWithoutCash ? <InlineAlert tone="warning">{t('pos.errorPayment')}</InlineAlert> : null}
          </div>

          <Field label={t('documents.notes')} htmlFor="pos-note">
            <Input id="pos-note" value={note} onChange={(event) => setNote(event.target.value)} maxLength={200} />
          </Field>

          <div className="form-grid">
            <label className="checkbox-row">
              <input type="checkbox" checked={createInvoice || tenderResolution.credit > 0} disabled={tenderResolution.credit > 0} onChange={(event) => setCreateInvoice(event.target.checked)} />
              <span className="small">{t('documents.facture')}</span>
            </label>
            <Field label={t('invoices.dueDate')} htmlFor="pos-due">
              <Input id="pos-due" type="number" min={0} max={365} value={dueDays} onChange={(event) => setDueDays(event.target.value)} />
            </Field>
          </div>

          <div className="pos-pay-sticky">
            <Button size="lg" fullWidth loading={submitting} onClick={() => void submitSale()} disabled={cart.length === 0} icon={<Receipt className="icon" aria-hidden="true" />}>
              {t('pos.completeSale')} · {money(totals.total)}
            </Button>
          </div>

          {held.length > 0 ? (
            <div className="stack" style={{ gap: 6 }}>
              <p className="field-label">
                {t('pos.heldTickets')} ({held.length})
              </p>
              {held.map((ticket) => (
                <div className="held-ticket" key={ticket.id}>
                  <span>
                    {dateTime(ticket.at)} · {ticket.lines.length} {t('sales.items')}
                  </span>
                  <span className="row" style={{ gap: 4 }}>
                    <button type="button" className="link-btn small" onClick={() => resumeTicket(ticket)}>
                      {t('pos.resume')}
                    </button>
                    <IconButton label={t('common.delete')} onClick={() => removeHeld(ticket.id)}>
                      <Trash2 className="icon" aria-hidden="true" />
                    </IconButton>
                  </span>
                </div>
              ))}
            </div>
          ) : null}
        </Card>
      </div>

      {/* Open register */}
      <Dialog
        open={openDialog}
        onOpenChange={setOpenDialog}
        title={t('pos.openRegister')}
        description={t('cash.openRegisterHint')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpenDialog(false)}>
              {t('common.cancel')}
            </Button>
            <Button loading={cashBusy} onClick={() => void openRegister()}>
              {t('pos.openSession')}
            </Button>
          </>
        }
      >
        <Field label={`${t('pos.openingFloat')} (DH)`} htmlFor="open-float">
          <Input id="open-float" inputMode="decimal" value={openingFloat} onChange={(event) => setOpeningFloat(event.target.value)} />
        </Field>
        {openError ? <InlineAlert tone="danger">{openError}</InlineAlert> : null}
      </Dialog>

      {/* Cash in / out */}
      <Dialog
        open={movementDialog !== null}
        onOpenChange={(open) => {
          if (!open) {
            setMovementDialog(null)
            setMovementError(null)
          }
        }}
        title={movementDialog === 'in' ? t('pos.cashIn') : t('pos.cashOut')}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setMovementDialog(null)}>
              {t('common.cancel')}
            </Button>
            <Button loading={cashBusy} onClick={() => void addMovement()}>
              {t('common.confirm')}
            </Button>
          </>
        }
      >
        <Field label={`${t('customers.amount')} (DH)`} htmlFor="mv-amount">
          <Input id="mv-amount" inputMode="decimal" value={movementAmount} onChange={(event) => setMovementAmount(event.target.value)} autoFocus />
        </Field>
        <Field label={t('stock.reason')} htmlFor="mv-reason">
          <Input id="mv-reason" value={movementReason} onChange={(event) => setMovementReason(event.target.value)} />
        </Field>
        {movementError ? <InlineAlert tone="danger">{movementError}</InlineAlert> : null}
      </Dialog>

      {/* Close register */}
      <Dialog
        open={closeDialog}
        onOpenChange={setCloseDialog}
        title={t('cash.closeConfirm')}
        description={t('pos.countedCash')}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCloseDialog(false)}>
              {t('common.cancel')}
            </Button>
            <Button loading={cashBusy} onClick={() => void closeRegister()}>
              {t('pos.closeSession')}
            </Button>
          </>
        }
      >
        <div className="totals-box">
          <div className="summary-row">
            <span>{t('cash.expected')}</span>
            <strong className="mono">{money(expectedCash)}</strong>
          </div>
          {liveDifference !== null ? (
            <div className="summary-row">
              <strong>{t('cash.difference')}</strong>
              <strong className="mono">{money(liveDifference)}</strong>
            </div>
          ) : null}
        </div>
        <Field label={`${t('pos.countedCash')} (DH)`} htmlFor="close-counted">
          <div className="row" style={{ alignItems: 'center' }}>
            <Input id="close-counted" inputMode="decimal" value={countedCash} onChange={(event) => setCountedCash(event.target.value)} autoFocus />
            <Button variant="secondary" size="sm" type="button" onClick={() => setCountedCash(moneyToInput(expectedCash))}>
              {t('pos.fillExpected')}
            </Button>
          </div>
        </Field>
        <Field label={t('documents.notes')} htmlFor="close-notes">
          <Textarea id="close-notes" value={closeNotes} onChange={(event) => setCloseNotes(event.target.value)} />
        </Field>
        {closeError ? <InlineAlert tone="danger">{closeError}</InlineAlert> : null}
      </Dialog>

      {/* Z report */}
      <Dialog
        open={zReport !== null}
        onOpenChange={(open) => {
          if (!open) setZReport(null)
        }}
        title={t('cash.zReport')}
        size="md"
        footer={
          <>
            {zReport ? (
              <Button
                variant="secondary"
                icon={<Printer className="icon" aria-hidden="true" />}
                onClick={() => void printZ()}
              >
                {t('common.print')}
              </Button>
            ) : null}
            <Button onClick={() => setZReport(null)}>{t('common.done')}</Button>
          </>
        }
      >
        {zReport ? (
          <div className="stack">
            <div className="totals-box">
              <div className="summary-row">
                <span>{zReport.sales_count} {t('home.salesCount')}</span>
                <strong className="mono">{money(zReport.sales_total)}</strong>
              </div>
              <div className="summary-row">
                <span>{t('reports.taxBase')}</span>
                <span className="mono">{money(zReport.sales_net)}</span>
              </div>
              <div className="summary-row">
                <span>{t('pos.tva')}</span>
                <span className="mono">{money(zReport.sales_tax)}</span>
              </div>
            </div>
            <table className="table">
              <thead>
                <tr>
                  <th>{t('table.method')}</th>
                  <th className="right">{t('sales.items')}</th>
                  <th className="right">{t('table.amount')}</th>
                </tr>
              </thead>
              <tbody>
                {zReport.by_method.map((item) => (
                  <tr key={item.method}>
                    <td>{methodLabel(t, item.method)}</td>
                    <td className="numeric">{item.count}</td>
                    <td className="numeric">{money(item.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="totals-box">
              <div className="summary-row">
                <span>{t('table.opening')}</span>
                <span className="mono">{money(zReport.session.opening_float)}</span>
              </div>
              <div className="summary-row">
                <span>{t('pos.cashIn')}</span>
                <span className="mono">{money(zReport.cash_in)}</span>
              </div>
              <div className="summary-row">
                <span>{t('pos.cashOut')}</span>
                <span className="mono">{money(zReport.cash_out)}</span>
              </div>
              <div className="summary-row">
                <strong>{t('cash.expected')}</strong>
                <strong className="mono">{money(zReport.expected_cash)}</strong>
              </div>
              <div className="summary-row">
                <span>{t('cash.counted')}</span>
                <span className="mono">{money(zReport.session.counted_cash ?? 0)}</span>
              </div>
              <div className="summary-row">
                <strong>{t('cash.difference')}</strong>
                <strong className="mono">{money(zReport.difference ?? 0)}</strong>
              </div>
            </div>
          </div>
        ) : null}
      </Dialog>

      {/* Receipt */}
      <Dialog
        open={receipt !== null}
        onOpenChange={(open) => {
          if (!open) setReceipt(null)
        }}
        title={t('pos.saleDone')}
        description={receipt ? (receipt.kind === 'offline' ? t('shell.offline') : receipt.detail.invoice_number ?? receipt.detail.sale.ref_) : undefined}
        size="md"
        footer={
          <>
            <Button variant="secondary" icon={<Printer className="icon" aria-hidden="true" />} onClick={() => void printTicket()}>
              {t('common.print')}
            </Button>
            {receipt && receipt.kind === 'sale' ? (
              <Button variant="secondary" icon={<Printer className="icon" aria-hidden="true" />} onClick={() => void reprintTicket()}>
                {t('pos.reprint')}
              </Button>
            ) : null}
            {receipt && receipt.kind === 'sale' && receipt.detail.sale.total > receipt.detail.sale.paid && !(receipt.payUrl ?? getPayLink(business?.id, receipt.detail.sale.id)?.url) ? (
              <Button variant="secondary" icon={<Receipt className="icon" aria-hidden="true" />} onClick={() => void ensurePayLink()}>
                {t('pos.payLinkBtn')}
              </Button>
            ) : null}
            {receipt && receipt.kind === 'sale' && receipt.detail.invoice_id ? (
              <Button variant="secondary" icon={<FileText className="icon" aria-hidden="true" />} onClick={() => void openInvoicePdf(receipt.detail.invoice_id as string)}>
                {t('documents.pdf')}
              </Button>
            ) : null}
            <Button variant="secondary" onClick={() => shareReceipt(receiptText, receiptCustomer?.phone ?? null)}>
              {t('pos.shareWhatsApp')}
            </Button>
            <Button onClick={() => setReceipt(null)}>{t('common.done')}</Button>
          </>
        }
      >
        {receipt ? (
          <div className="stack">
            {receipt.kind === 'offline' ? (
              <InlineAlert tone="warning">{t('shell.pendingCommands', { count: 1 })}</InlineAlert>
            ) : null}
            {receipt.reprint ? <Badge tone="warning">DUPLICATA</Badge> : null}
            {receipt.kind === 'sale' && receipt.detail.sale.total > receipt.detail.sale.paid ? (
              <div className="stack" style={{ gap: 4 }}>
                <Badge tone="warning">
                  {money(receipt.detail.sale.total - receipt.detail.sale.paid)}
                </Badge>
                {(() => {
                  const url = receipt.payUrl ?? getPayLink(business?.id, receipt.detail.sale.id)?.url ?? null
                  return url ? (
                    <a className="small" href={url} target="_blank" rel="noopener noreferrer" style={{ wordBreak: 'break-all' }}>
                      {url}
                    </a>
                  ) : null
                })()}
              </div>
            ) : null}
            <table className="table">
              <tbody>
                {(receipt.kind === 'sale' ? receipt.detail.lines : receipt.lines).map((line, index) => (
                  <tr key={index}>
                    <td>
                      <strong>{line.name}</strong>
                      <div className="small muted">
                        {qtyToInput('quantity_milli' in line ? line.quantity_milli : line.quantityMilli)} × {money('unit_price' in line ? line.unit_price : line.unitPrice)}
                      </div>
                    </td>
                    <td className="numeric">{money('quantity_milli' in line ? line.gross : Math.round((line.unitPrice * line.quantityMilli) / 1000))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="totals-box">
              <div className="summary-row">
                <strong>{t('pos.total')}</strong>
                <strong className="mono">{money(receipt.kind === 'sale' ? receipt.detail.sale.total : receipt.total)}</strong>
              </div>
              <div className="summary-row">
                <span>{t('sales.paid')}</span>
                <span className="mono">{money(receipt.kind === 'sale' ? receipt.detail.sale.paid : receipt.tendered)}</span>
              </div>
              {receipt.kind === 'sale' && receipt.detail.sale.change_due > 0 ? (
                <div className="summary-row">
                  <span>{t('pos.changeDue')}</span>
                  <strong className="mono">{money(receipt.detail.sale.change_due)}</strong>
                </div>
              ) : null}
              {receipt.kind === 'offline' && receipt.change > 0 ? (
                <div className="summary-row">
                  <span>{t('pos.changeDue')}</span>
                  <strong className="mono">{money(receipt.change)}</strong>
                </div>
              ) : null}
              {receipt.kind === 'sale' && receipt.detail.invoice_number ? (
                <div className="summary-row">
                  <span>{t('invoices.number')}</span>
                  <strong className="mono">{receipt.detail.invoice_number}</strong>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </Dialog>
    </div>
  )
}
