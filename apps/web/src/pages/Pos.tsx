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
import { fetchBlob, isApiError, unwrap, type Schemas } from '@managie/api-client'
import { Badge, Button, Card, Dialog, EmptyState, Field, IconButton, InlineAlert, Input, Select, Skeleton, Textarea, useToast } from '@managie/ui-web'
import { API_URL, api, apiBridge, tokens } from '@/lib/api'
import { isTauri, printEscPos } from '@/lib/desktop'
import { errorMessage, methodLabel, moneyToInput, parseMoneyInput, parseQtyInput, qtyToInput, whatsappLink } from '@/lib/format'
import { useI18n } from '@/lib/i18n'
import { queueSale } from '@/lib/offline'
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
  total: number
  tendered: number
  change: number
  lines: { name: string; quantityMilli: number; unitPrice: number }[]
  customerId: string | null
}

type ReceiptState = { kind: 'sale'; detail: SaleDetail } | OfflineReceipt

const METHODS = [
  { id: 'cash', icon: Banknote },
  { id: 'card', icon: CreditCard },
  { id: 'cheque', icon: FileText },
  { id: 'transfer', icon: Landmark },
  { id: 'mobile_wallet', icon: Wallet },
  { id: 'bill_of_exchange', icon: FileText },
  { id: 'credit', icon: Receipt },
] as const

const HELD_KEY = 'managie.heldTickets'

function loadHeld(): HeldTicket[] {
  try {
    const raw = window.localStorage.getItem(HELD_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as HeldTicket[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function saveHeld(tickets: HeldTicket[]) {
  try {
    window.localStorage.setItem(HELD_KEY, JSON.stringify(tickets))
  } catch {
    // quota or private mode
  }
}

function printReceipt(title: string, lines: string[]) {
  const win = window.open('', '_blank', 'noopener,noreferrer,width=380,height=600')
  if (!win) return
  const escape = (value: string) => value.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] ?? ch)
  win.document.write(`<!doctype html><html><head><title>${escape(title)}</title><style>body{font-family:monospace;font-size:12px;padding:12px;white-space:pre-wrap}div{margin:2px 0}</style></head><body>${lines.map((line) => `<div>${escape(line)}</div>`).join('')}</body></html>`)
  win.document.close()
  win.focus()
  win.print()
}

export function PosPage() {
  const { t, money, qty, dateTime } = useI18n()
  const { business } = useSession()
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
  const [held, setHeld] = useState<HeldTicket[]>(loadHeld)
  const [receipt, setReceipt] = useState<ReceiptState | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Cash register dialogs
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
  const scanRef = useRef<HTMLInputElement>(null)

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
      const amount = raw === '' ? Math.max(0, remaining) : Number.isNaN(parseMoneyInput(raw)) ? 0 : parseMoneyInput(raw)
      if (tender.method !== 'credit') remaining -= amount
      return { method: tender.method, amount }
    })
  }, [tenders, totals.total])

  const tendered = resolvedTenders.filter((tender) => tender.method !== 'credit').reduce((sum, tender) => sum + tender.amount, 0)
  const change = Math.max(0, tendered - totals.total)
  const shortfall = Math.max(0, totals.total - tendered)
  const hasCreditRow = tenders.some((tender) => tender.method === 'credit')
  const needsCustomer = shortfall > 0 || hasCreditRow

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
    saveHeld(next)
    resetSale()
    toast.info(t('pos.ticketHeld'))
  }

  const resumeTicket = (ticket: HeldTicket) => {
    setCart(ticket.lines)
    setCustomerId(ticket.customerId ?? '')
    setNote(ticket.note)
    const next = held.filter((item) => item.id !== ticket.id)
    setHeld(next)
    saveHeld(next)
  }

  const removeHeld = (id: string) => {
    const next = held.filter((item) => item.id !== id)
    setHeld(next)
    saveHeld(next)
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
      create_invoice: createInvoice || shortfall > 0 || hasCreditRow,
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
          setReceipt({
            kind: 'offline',
            total: totals.total,
            tendered,
            change,
            lines: cart.map((line) => ({ name: line.name, quantityMilli: line.quantityMilli, unitPrice: line.unitPrice })),
            customerId: customerId || null,
          })
          resetSale()
          toast.info(t('pos.saleDone'))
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
    setCashBusy(true)
    try {
      const value = openingFloat.trim() === '' ? 0 : parseMoneyInput(openingFloat)
      await api.POST('/v1/cash/sessions', { body: { opening_float: Number.isNaN(value) ? 0 : value } })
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
    try {
      const amount = parseMoneyInput(movementAmount)
      if (Number.isNaN(amount) || amount <= 0) {
        setError(t('common.invalidValue'))
        return
      }
      await api.POST('/v1/cash/movements', { body: { kind: movementDialog, amount, reason: movementReason.trim() || null } })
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

  const openInvoicePdf = async (invoiceId: string) => {
    try {
      const blob = await fetchBlob(API_URL, tokens, apiBridge.businessId, `/v1/documents/${invoiceId}/pdf`)
      const url = URL.createObjectURL(blob)
      window.open(url, '_blank', 'noopener,noreferrer')
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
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

  const receiptCustomer = receipt ? customers.find((c) => c.id === (receipt.kind === 'sale' ? receipt.detail.sale.customer_id : receipt.customerId)) ?? null : null
  const receiptText = (() => {
    if (!receipt) return ''
    if (receipt.kind === 'offline') {
      return [business?.name ?? 'managie.ma', t('pos.saleDone'), ...receipt.lines.map((l) => `${l.name} x${qtyToInput(l.quantityMilli)} = ${money(Math.round((l.unitPrice * l.quantityMilli) / 1000))}`), `${t('pos.total')}: ${money(receipt.total)}`].join('\n')
    }
    const detail = receipt.detail
    return [
      business?.name ?? 'managie.ma',
      `${t('sales.ref')}: ${detail.sale.ref_}`,
      ...detail.lines.map((l) => `${l.name} x${qtyToInput(l.quantity_milli)} = ${money(l.gross)}`),
      `${t('pos.total')}: ${money(detail.sale.total)}`,
      detail.invoice_number ? `${t('invoices.number')}: ${detail.invoice_number}` : '',
    ]
      .filter(Boolean)
      .join('\n')
  })()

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
              <Button variant="secondary" size="sm" onClick={() => setMovementDialog('in')}>
                {t('pos.cashIn')}
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setMovementDialog('out')}>
                {t('pos.cashOut')}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setCountedCash('')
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
                    <input
                      className="qty-input"
                      aria-label={`${t('pos.quantity')} ${line.name}`}
                      inputMode="decimal"
                      value={qtyToInput(line.quantityMilli)}
                      onChange={(event) => {
                        const parsed = parseQtyInput(event.target.value)
                        if (!Number.isNaN(parsed)) setQty(line.key, parsed)
                      }}
                    />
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
                      placeholder={moneyToInput(totals.total)}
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
            {tenders.some((tender) => tender.method === 'cash') && tendered >= totals.total && totals.total > 0 ? (
              <div className="summary-row">
                <span>{t('pos.changeDue')}</span>
                <strong className="mono">{money(change)}</strong>
              </div>
            ) : null}
            {shortfall > 0 && totals.total > 0 ? (
              <div className="summary-row" style={{ color: 'var(--m-warning)' }}>
                <span>{t('pos.credit')}</span>
                <strong className="mono">{money(shortfall)}</strong>
              </div>
            ) : null}
          </div>

          <Field label={t('documents.notes')} htmlFor="pos-note">
            <Input id="pos-note" value={note} onChange={(event) => setNote(event.target.value)} maxLength={200} />
          </Field>

          <div className="form-grid">
            <label className="checkbox-row">
              <input type="checkbox" checked={createInvoice || shortfall > 0} disabled={shortfall > 0} onChange={(event) => setCreateInvoice(event.target.checked)} />
              <span className="small">{t('documents.facture')}</span>
            </label>
            <Field label={t('invoices.dueDate')} htmlFor="pos-due">
              <Input id="pos-due" type="number" min={0} max={365} value={dueDays} onChange={(event) => setDueDays(event.target.value)} />
            </Field>
          </div>

          <Button size="lg" fullWidth loading={submitting} onClick={() => void submitSale()} disabled={cart.length === 0} icon={<Receipt className="icon" aria-hidden="true" />}>
            {t('pos.completeSale')} · {money(totals.total)}
          </Button>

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
      </Dialog>

      {/* Cash in / out */}
      <Dialog
        open={movementDialog !== null}
        onOpenChange={(open) => {
          if (!open) setMovementDialog(null)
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
        <Field label={`${t('pos.countedCash')} (DH)`} htmlFor="close-counted">
          <Input id="close-counted" inputMode="decimal" value={countedCash} onChange={(event) => setCountedCash(event.target.value)} autoFocus />
        </Field>
        <Field label={t('documents.notes')} htmlFor="close-notes">
          <Textarea id="close-notes" value={closeNotes} onChange={(event) => setCloseNotes(event.target.value)} />
        </Field>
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
                onClick={() =>
                  printReceipt(t('cash.zReport'), [
                    business?.name ?? 'managie.ma',
                    `${t('cash.zReport')} — ${dateTime(zReport.session.closed_at ?? zReport.session.opened_at)}`,
                    `${zReport.sales_count} ${t('home.salesCount')}`,
                    `${t('cash.salesTotal')}: ${money(zReport.sales_total)}`,
                    ...zReport.by_method.map((m) => `${methodLabel(t, m.method)}: ${money(m.amount)} (${m.count})`),
                    `${t('table.opening')}: ${money(zReport.session.opening_float)}`,
                    `${t('pos.cashIn')}: ${money(zReport.cash_in)}`,
                    `${t('pos.cashOut')}: ${money(zReport.cash_out)}`,
                    `${t('cash.expected')}: ${money(zReport.expected_cash)}`,
                    `${t('cash.counted')}: ${money(zReport.session.counted_cash ?? 0)}`,
                    `${t('cash.difference')}: ${money(zReport.difference ?? 0)}`,
                  ])
                }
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
            <Button variant="secondary" icon={<Printer className="icon" aria-hidden="true" />} onClick={() => printReceipt(t('pos.receipt'), receiptText.split('\n'))}>
              {t('common.print')}
            </Button>
            {isTauri() ? (
              <Button
                variant="secondary"
                icon={<Printer className="icon" aria-hidden="true" />}
                onClick={() => {
                  void printEscPos(receiptText.split('\n'), { openDrawer: receipt !== null && receipt.kind === 'sale' && receipt.detail.payments.length > 0, target: undefined })
                    .then(() => toast.success(t('pos.saleDone')))
                    .catch((err) => toast.error(errorMessage(t, err)))
                }}
              >
                {t('pos.printEscPos')}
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
