import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, Eye, FilePlus, FileText, Pencil, Plus, Search, Trash2, X } from 'lucide-react'
import { centimes, computeDocument, type TaxMode } from '@managie/domain'
import { unwrap, type Schemas } from '@managie/api-client'
import { Badge, Button, Card, ConfirmDialog, Dialog, EmptyState, Field, IconButton, InlineAlert, Input, PageHeader, Select, Skeleton, Textarea, useToast } from '@managie/ui-web'
import { api, fetchApiBlob } from '@/lib/api'
import { docStatusTone, docTypeLabel, errorMessage, moneyToInput, parseMoneyInput, parseQtyInput, qtyToInput, todayIsoDate } from '@/lib/format'
import { activeTaxRates, defaultTaxRateId } from '@/lib/tax'
import { downloadBlob, openBlob } from '@/lib/print'
import { useI18n } from '@/lib/i18n'
import { useSession } from '@/lib/session'
import { DraftNumberInput } from '@/components/DraftNumberInput'

type DocumentRow = Schemas['Document']
type DocumentDetail = Schemas['DocumentDetail']

interface LineDraft {
  key: string
  productId: string
  description: string
  quantityMilli: number
  unitPrice: number
  taxRateId: string
}

interface EditorState {
  id: string | null
  docType: string
  customerId: string
  dueDate: string
  paymentTerms: string
  notes: string
  lines: LineDraft[]
}

const DOC_TYPES = ['devis', 'commande', 'bl', 'facture'] as const

export function DocumentsPage() {
  const { t, money, qty, date, dateTime } = useI18n()
  const { business } = useSession()
  const toast = useToast()
  const queryClient = useQueryClient()

  const [typeFilter, setTypeFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [search, setSearch] = useState('')
  const [viewing, setViewing] = useState<DocumentDetail | null>(null)
  const [editor, setEditor] = useState<EditorState | null>(null)
  const [editorError, setEditorError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [issuing, setIssuing] = useState<DocumentRow | null>(null)
  const [deleting, setDeleting] = useState<DocumentRow | null>(null)
  const [creditFor, setCreditFor] = useState<DocumentRow | null>(null)
  const [creditReason, setCreditReason] = useState('')
  const [busy, setBusy] = useState(false)

  const docsQuery = useQuery({
    queryKey: ['documents', typeFilter, statusFilter],
    queryFn: async () => {
      const query: { doc_type?: string; status?: string; limit: number } = { limit: 200 }
      if (typeFilter) query.doc_type = typeFilter
      if (statusFilter) query.status = statusFilter
      return unwrap(await api.GET('/v1/documents', { params: { query } }))
    },
  })
  const customersQuery = useQuery({ queryKey: ['customers'], queryFn: async () => unwrap(await api.GET('/v1/customers')) })
  const productsQuery = useQuery({ queryKey: ['products'], queryFn: async () => unwrap(await api.GET('/v1/products')) })
  const ratesQuery = useQuery({ queryKey: ['tax-rates'], queryFn: async () => unwrap(await api.GET('/v1/tax-rates')) })

  const docs = docsQuery.data ?? []
  const customers = customersQuery.data ?? []
  const products = productsQuery.data ?? []
  const rates = ratesQuery.data ?? []
  const taxDate = todayIsoDate()
  const activeRates = useMemo(() => activeTaxRates(rates, taxDate), [rates, taxDate])

  const customerMap = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers])
  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products])
  const rateById = useMemo(() => new Map(activeRates.map((r) => [r.id, r])), [activeRates])

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase()
    if (!needle) return docs
    return docs.filter((doc) => {
      const customer = doc.customer_id ? customerMap.get(doc.customer_id) : null
      return (doc.number ?? '').toLowerCase().includes(needle) || (customer?.name ?? '').toLowerCase().includes(needle) || `${t(`documents.${doc.doc_type}`)}`.toLowerCase().includes(needle)
    })
  }, [docs, search, customerMap, t])

  const taxMode: TaxMode = business && !business.subject_to_tva ? 'exempt' : business?.default_tax_mode === 'ht' ? 'ht' : 'ttc'

  const editorTotals = useMemo(() => {
    if (!editor || editor.lines.length === 0) return { net: 0, tax: 0, gross: 0 }
    try {
      const result = computeDocument(
        editor.lines.map((line, index) => ({
          id: String(index),
          unitPrice: centimes(Math.round(line.unitPrice)),
          quantityMilli: line.quantityMilli,
          taxRateBasisPoints: rateById.get(line.taxRateId)?.rateBasisPoints ?? 0,
          taxMode,
        })),
      )
      return { net: Number(result.totalNet), tax: Number(result.totalTax), gross: Number(result.totalGross) }
    } catch {
      const gross = editor.lines.reduce((sum, line) => sum + Math.round((line.unitPrice * line.quantityMilli) / 1000), 0)
      return { net: gross, tax: 0, gross }
    }
  }, [editor, rateById, taxMode])

  const openCreate = (docType: string = 'devis') => {
    const taxRateId = defaultTaxRateId(rates, business?.subject_to_tva !== false, taxDate)
    if (!taxRateId) {
      toast.error(t('settings.noRates'))
      return
    }
    setEditorError(null)
    setEditor({
      id: null,
      docType,
      customerId: '',
      dueDate: '',
      paymentTerms: '',
      notes: '',
      lines: [{ key: crypto.randomUUID(), productId: '', description: '', quantityMilli: 1000, unitPrice: 0, taxRateId }],
    })
  }

  const addEditorLine = () => {
    if (!editor) return
    const taxRateId = defaultTaxRateId(rates, business?.subject_to_tva !== false, taxDate)
    if (!taxRateId) {
      setEditorError(t('settings.noRates'))
      return
    }
    setEditor({
      ...editor,
      lines: [...editor.lines, { key: crypto.randomUUID(), productId: '', description: '', quantityMilli: 1000, unitPrice: 0, taxRateId }],
    })
  }

  const openEdit = async (row: DocumentRow) => {
    try {
      const detail = unwrap(await api.GET('/v1/documents/{id}', { params: { path: { id: row.id } } }))
      setEditorError(null)
      setEditor({
        id: detail.document.id,
        docType: detail.document.doc_type,
        customerId: detail.document.customer_id ?? '',
        dueDate: detail.document.due_date ?? '',
        paymentTerms: detail.document.payment_terms ?? '',
        notes: detail.document.notes ?? '',
        lines: detail.lines.map((line) => ({
          key: line.id,
          productId: line.product_id ?? '',
          description: line.description,
          quantityMilli: line.quantity_milli,
          unitPrice: line.unit_price,
          taxRateId: line.tax_rate_id,
        })),
      })
    } catch (err) {
      toast.error(errorMessage(t, err))
    }
  }

  const updateLine = (key: string, patch: Partial<LineDraft>) => {
    setEditor((current) => (current ? { ...current, lines: current.lines.map((line) => (line.key === key ? { ...line, ...patch } : line)) } : current))
  }

  const pickProduct = (key: string, productId: string) => {
    const product = productMap.get(productId)
    if (product) {
      // Keep the quantity already typed on the line when switching product.
      updateLine(key, {
        productId,
        description: product.name,
        unitPrice: product.sell_price,
        taxRateId: product.tax_rate_id,
      })
    } else {
      updateLine(key, { productId: '' })
    }
  }

  const saveDocument = async (issueNow: boolean) => {
    if (!editor) return
    setEditorError(null)
    if (editor.lines.length === 0) {
      setEditorError(t('documents.addLine'))
      return
    }
    for (const line of editor.lines) {
      if (!line.productId && !line.description.trim()) {
        setEditorError(t('products.requiredField'))
        return
      }
      if (line.quantityMilli <= 0 || line.unitPrice < 0) {
        setEditorError(t('common.invalidValue'))
        return
      }
      if (!line.productId && !line.taxRateId) {
        setEditorError(t('settings.noRates'))
        return
      }
    }
    if (issueNow && editor.docType === 'facture' && !editor.customerId) {
      setEditorError(t('pos.creditRequiresCustomer'))
      return
    }
    const body = {
      doc_type: editor.docType,
      customer_id: editor.customerId || null,
      due_date: editor.dueDate || null,
      payment_terms: editor.paymentTerms.trim() || null,
      notes: editor.notes.trim() || null,
      tax_mode: null,
      lines: editor.lines.map((line) => ({
        id: null,
        product_id: line.productId || null,
        description: line.productId ? null : line.description.trim(),
        quantity_milli: line.quantityMilli,
        unit_price: Math.round(line.unitPrice),
        tax_rate_id: line.productId ? null : line.taxRateId,
        tax_mode: null,
      })),
      issue: issueNow && editor.docType !== 'avoir',
    }
    setSaving(true)
    try {
      if (editor.id) {
        unwrap(await api.PATCH('/v1/documents/{id}', { params: { path: { id: editor.id } }, body }))
        toast.success(t('documents.draftSaved'))
      } else {
        unwrap(await api.POST('/v1/documents', { body }))
        toast.success(issueNow ? t('documents.issuedDone') : t('documents.created'))
      }
      setEditor(null)
      await queryClient.invalidateQueries()
    } catch (err) {
      setEditorError(errorMessage(t, err))
    } finally {
      setSaving(false)
    }
  }

  const doIssue = async () => {
    if (!issuing) return
    setBusy(true)
    try {
      unwrap(await api.POST('/v1/documents/{id}/issue', { params: { path: { id: issuing.id } } }))
      toast.success(t('documents.issuedDone'))
      setIssuing(null)
      await queryClient.invalidateQueries()
    } catch (err) {
      toast.error(errorMessage(t, err))
    } finally {
      setBusy(false)
    }
  }

  const doDelete = async () => {
    if (!deleting) return
    setBusy(true)
    try {
      unwrap(await api.DELETE('/v1/documents/{id}', { params: { path: { id: deleting.id } } }))
      toast.success(t('documents.deleted'))
      setDeleting(null)
      await queryClient.invalidateQueries()
    } catch (err) {
      toast.error(errorMessage(t, err))
    } finally {
      setBusy(false)
    }
  }

  const doCreditNote = async () => {
    if (!creditFor) return
    setBusy(true)
    try {
      const note = unwrap(await api.POST('/v1/documents/{id}/credit-note', { params: { path: { id: creditFor.id } }, body: { reason: creditReason.trim() || null } }))
      toast.success(note.document.number ? `${t('documents.creditNoteDone')} · ${note.document.number}` : t('documents.creditNoteDone'))
      setCreditFor(null)
      setCreditReason('')
      await queryClient.invalidateQueries()
    } catch (err) {
      toast.error(errorMessage(t, err))
    } finally {
      setBusy(false)
    }
  }

  const openDetail = async (row: DocumentRow) => {
    try {
      setViewing(unwrap(await api.GET('/v1/documents/{id}', { params: { path: { id: row.id } } })))
    } catch (err) {
      toast.error(errorMessage(t, err))
    }
  }

  const openPdf = async (id: string) => {
    try {
      const blob = await fetchApiBlob(`/v1/documents/${id}/pdf`)
      openBlob(blob, `document-${id}.pdf`)
    } catch (err) {
      toast.error(errorMessage(t, err))
    }
  }

  const downloadJson = async (id: string, number: string | null | undefined) => {
    try {
      const blob = await fetchApiBlob(`/v1/documents/${id}/export.json`)
      downloadBlob(blob, `${(number ?? 'document').replace(/[^\w.-]/g, '_')}.json`)
    } catch (err) {
      toast.error(errorMessage(t, err))
    }
  }

  return (
    <div className="page">
      <PageHeader
        title={t('documents.title')}
        description={t('documents.newDraftHint')}
        actions={
          <Button icon={<Plus className="icon" aria-hidden="true" />} onClick={() => openCreate('facture')}>
            {t('documents.new')}
          </Button>
        }
      />
      <Card className="card-flush">
        <div className="card-pad filter-bar">
          <div className="search-input">
            <Search className="icon" aria-hidden="true" />
            <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('invoices.search')} aria-label={t('invoices.search')} />
          </div>
          <Field label={t('documents.type')} htmlFor="doc-type-filter">
            <Select id="doc-type-filter" value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)}>
              <option value="">{t('common.all')}</option>
              {(['devis', 'commande', 'bl', 'facture', 'avoir'] as const).map((type) => (
                <option key={type} value={type}>
                  {docTypeLabel(t, type)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('table.status')} htmlFor="doc-status-filter">
            <Select id="doc-status-filter" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
              <option value="">{t('common.all')}</option>
              <option value="draft">{t('status.draft')}</option>
              <option value="issued">{t('status.issued')}</option>
            </Select>
          </Field>
          <Button variant="secondary" icon={<FilePlus className="icon" aria-hidden="true" />} onClick={() => openCreate('devis')}>
            {t('documents.devis')}
          </Button>
        </div>
        <div className="table-wrap">
          {docsQuery.isLoading ? (
            <div className="card-pad stack">
              <Skeleton />
              <Skeleton />
              <Skeleton />
            </div>
          ) : filtered.length === 0 ? (
            <EmptyState icon={<FileText className="icon" aria-hidden="true" />} title={t('invoices.empty')} description={t('invoices.emptyHint')} action={<Button onClick={() => openCreate('facture')}>{t('documents.new')}</Button>} />
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>{t('documents.number')}</th>
                  <th>{t('documents.type')}</th>
                  <th>{t('table.client')}</th>
                  <th>{t('table.date')}</th>
                  <th className="right">{t('table.total')}</th>
                  <th>{t('table.status')}</th>
                  <th>
                    <span className="sr-only">{t('common.actions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((doc) => {
                  const customer = doc.customer_id ? customerMap.get(doc.customer_id) : null
                  const draft = doc.status === 'draft'
                  return (
                    <tr key={doc.id}>
                      <td>
                        <strong className="mono">{doc.number ?? t('documents.draft')}</strong>
                      </td>
                      <td>{docTypeLabel(t, doc.doc_type)}</td>
                      <td>{customer?.name ?? t('documents.none')}</td>
                      <td>{date(doc.issued_at ?? doc.created_at)}</td>
                      <td className="numeric">{money(doc.total_gross)}</td>
                      <td>
                        <Badge tone={draft ? 'neutral' : docStatusTone(doc.doc_type === 'facture' ? 'issued' : 'issued')}>{draft ? t('status.draft') : t('status.issued')}</Badge>
                      </td>
                      <td>
                        <div className="table-actions">
                          {draft ? (
                            <>
                              <IconButton label={t('common.edit')} onClick={() => void openEdit(doc)}>
                                <Pencil className="icon" aria-hidden="true" />
                              </IconButton>
                              <Button variant="secondary" size="sm" onClick={() => setIssuing(doc)}>
                                {t('documents.issue')}
                              </Button>
                              <IconButton label={t('common.delete')} onClick={() => setDeleting(doc)}>
                                <Trash2 className="icon" aria-hidden="true" />
                              </IconButton>
                            </>
                          ) : (
                            <>
                              <IconButton label={t('invoices.view')} onClick={() => void openDetail(doc)}>
                                <Eye className="icon" aria-hidden="true" />
                              </IconButton>
                              <IconButton label={t('documents.pdf')} onClick={() => void openPdf(doc.id)}>
                                <FileText className="icon" aria-hidden="true" />
                              </IconButton>
                              <IconButton label={t('documents.exportJson')} onClick={() => void downloadJson(doc.id, doc.number)}>
                                <Download className="icon" aria-hidden="true" />
                              </IconButton>
                              {doc.doc_type === 'facture' ? (
                                <Button variant="secondary" size="sm" onClick={() => { setCreditFor(doc); setCreditReason('') }}>
                                  {t('documents.creditNote')}
                                </Button>
                              ) : null}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>
      </Card>

      {/* Document editor */}
      <Dialog
        open={editor !== null}
        onOpenChange={(open) => {
          if (!open) setEditor(null)
        }}
        title={editor?.id ? t('documents.edit') : t('documents.new')}
        size="xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditor(null)}>
              {t('common.cancel')}
            </Button>
            <Button variant="secondary" loading={saving} onClick={() => void saveDocument(false)}>
              {t('common.save')} ({t('status.draft')})
            </Button>
            {editor && editor.docType !== 'avoir' && editor.docType !== 'devis' && editor.docType !== 'commande' && editor.docType !== 'bl' ? (
              <Button loading={saving} onClick={() => void saveDocument(true)}>
                {t('documents.issue')}
              </Button>
            ) : null}
          </>
        }
      >
        {editor ? (
          <>
            {editorError ? <InlineAlert tone="danger">{editorError}</InlineAlert> : null}
            <div className="form-grid-3">
              <Field label={t('documents.type')} htmlFor="doc-type" required>
                <Select id="doc-type" value={editor.docType} disabled={Boolean(editor.id)} onChange={(event) => setEditor({ ...editor, docType: event.target.value })}>
                  {DOC_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {docTypeLabel(t, type)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={t('table.client')} htmlFor="doc-customer">
                <Select id="doc-customer" value={editor.customerId} onChange={(event) => setEditor({ ...editor, customerId: event.target.value })}>
                  <option value="">{t('documents.none')}</option>
                  {customers.map((customer) => (
                    <option key={customer.id} value={customer.id}>
                      {customer.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={t('documents.dueDate')} htmlFor="doc-due">
                <Input id="doc-due" type="date" value={editor.dueDate} min={todayIsoDate()} onChange={(event) => setEditor({ ...editor, dueDate: event.target.value })} />
              </Field>
            </div>
            <div>
              <div className="row-between">
                <p className="field-label">{t('documents.lines')}</p>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<Plus className="icon" aria-hidden="true" />}
                  onClick={addEditorLine}
                >
                  {t('documents.addLine')}
                </Button>
              </div>
              <div className="stack" style={{ marginTop: 8 }}>
                {editor.lines.map((line, index) => (
                  <div key={line.key} className="card" style={{ padding: 12, borderRadius: 'var(--m-radius-lg)' }}>
                    <div className="form-grid-3">
                      <Field label={t('table.product')} htmlFor={`line-product-${index}`}>
                        <Select id={`line-product-${index}`} value={line.productId} onChange={(event) => pickProduct(line.key, event.target.value)}>
                          <option value="">{t('documents.description')}</option>
                          {products.map((product) => (
                            <option key={product.id} value={product.id}>
                              {product.name}
                            </option>
                          ))}
                        </Select>
                      </Field>
                      <Field label={t('documents.description')} htmlFor={`line-desc-${index}`} required={!line.productId}>
                        <Input
                          id={`line-desc-${index}`}
                          value={line.description}
                          disabled={Boolean(line.productId)}
                          onChange={(event) => updateLine(line.key, { description: event.target.value })}
                        />
                      </Field>
                      <Field label={t('invoices.tax')} htmlFor={`line-tax-${index}`}>
                        <Select id={`line-tax-${index}`} value={line.taxRateId} disabled={Boolean(line.productId)} onChange={(event) => updateLine(line.key, { taxRateId: event.target.value })}>
                          {activeRates.map((rate) => (
                            <option key={rate.id} value={rate.id}>
                              {rate.label}
                            </option>
                          ))}
                        </Select>
                      </Field>
                    </div>
                    <div className="row" style={{ marginTop: 10, alignItems: 'flex-end', gap: 10 }}>
                      <Field label={t('table.qty')} htmlFor={`line-qty-${index}`} className="grow">
                        <DraftNumberInput
                          id={`line-qty-${index}`}
                          value={line.quantityMilli}
                          format={qtyToInput}
                          parse={parseQtyInput}
                          min={1}
                          onCommit={(quantityMilli) => updateLine(line.key, { quantityMilli })}
                        />
                      </Field>
                      <Field label={`${t('documents.price')} (DH)`} htmlFor={`line-price-${index}`} className="grow">
                        <DraftNumberInput
                          id={`line-price-${index}`}
                          value={line.unitPrice}
                          format={moneyToInput}
                          parse={parseMoneyInput}
                          min={0}
                          onCommit={(unitPrice) => updateLine(line.key, { unitPrice })}
                        />
                      </Field>
                      <div className="row" style={{ gap: 6, paddingBottom: 4 }}>
                        <strong className="mono">{money(Math.round((line.unitPrice * line.quantityMilli) / 1000))}</strong>
                        <IconButton
                          label={t('documents.removeLine')}
                          onClick={() => setEditor({ ...editor, lines: editor.lines.filter((item) => item.key !== line.key) })}
                          disabled={editor.lines.length === 1}
                        >
                          <X className="icon" aria-hidden="true" />
                        </IconButton>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="totals-box">
              <div className="summary-row">
                <span>{t('invoices.net')}</span>
                <span className="mono">{money(editorTotals.net)}</span>
              </div>
              <div className="summary-row">
                <span>{t('pos.tva')}</span>
                <span className="mono">{money(editorTotals.tax)}</span>
              </div>
              <div className="summary-row">
                <strong>{t('pos.total')}</strong>
                <strong className="summary-total">{money(editorTotals.gross)}</strong>
              </div>
            </div>
            <div className="form-grid">
              <Field label={t('documents.terms')} htmlFor="doc-terms">
                <Input id="doc-terms" value={editor.paymentTerms} onChange={(event) => setEditor({ ...editor, paymentTerms: event.target.value })} placeholder="Paiement à 30 jours" />
              </Field>
              <Field label={t('documents.notes')} htmlFor="doc-notes">
                <Input id="doc-notes" value={editor.notes} onChange={(event) => setEditor({ ...editor, notes: event.target.value })} />
              </Field>
            </div>
          </>
        ) : null}
      </Dialog>

      {/* Document detail */}
      <Dialog
        open={viewing !== null}
        onOpenChange={(open) => {
          if (!open) setViewing(null)
        }}
        title={viewing ? `${docTypeLabel(t, viewing.document.doc_type)} ${viewing.document.number ?? ''}` : ''}
        size="lg"
        footer={
          <>
            {viewing ? (
              <>
                <Button variant="secondary" icon={<Download className="icon" aria-hidden="true" />} onClick={() => void downloadJson(viewing.document.id, viewing.document.number)}>
                  {t('documents.exportJson')}
                </Button>
                <Button variant="secondary" icon={<FileText className="icon" aria-hidden="true" />} onClick={() => void openPdf(viewing.document.id)}>
                  {t('documents.pdf')}
                </Button>
              </>
            ) : null}
            <Button onClick={() => setViewing(null)}>{t('common.close')}</Button>
          </>
        }
      >
        {viewing ? (
          <div className="stack">
            <div className="row-between">
              <div>
                <p className="small muted">{t('invoices.issuedAt')}: {dateTime(viewing.document.issued_at)}</p>
                {viewing.document.due_date ? <p className="small muted">{t('invoices.dueDate')}: {date(viewing.document.due_date)}</p> : null}
              </div>
              <Badge tone={docStatusTone(viewing.payment_status)}>
                {viewing.payment_status === 'paid' ? t('status.paid') : viewing.payment_status === 'partial' ? t('status.partial') : viewing.payment_status === 'late' ? t('status.late') : t('status.pending')}
              </Badge>
            </div>
            <table className="table">
              <thead>
                <tr>
                  <th>{t('documents.description')}</th>
                  <th className="right">{t('table.qty')}</th>
                  <th className="right">{t('table.unitPrice')}</th>
                  <th className="right">{t('invoices.gross')}</th>
                </tr>
              </thead>
              <tbody>
                {viewing.lines.map((line) => (
                  <tr key={line.id}>
                    <td>
                      <strong>{line.description}</strong>
                      <div className="small muted">{line.tax_bp / 100} %</div>
                    </td>
                    <td className="numeric">{qty(line.quantity_milli, 'piece')}</td>
                    <td className="numeric">{money(line.unit_price)}</td>
                    <td className="numeric">{money(line.gross)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="totals-box">
              <div className="summary-row">
                <span>{t('invoices.net')}</span>
                <span className="mono">{money(viewing.document.total_net)}</span>
              </div>
              <div className="summary-row">
                <span>{t('invoices.tax')}</span>
                <span className="mono">{money(viewing.document.total_tax)}</span>
              </div>
              <div className="summary-row">
                <strong>{t('invoices.gross')}</strong>
                <strong className="mono">{money(viewing.document.total_gross)}</strong>
              </div>
              {viewing.document.doc_type === 'facture' && viewing.document.status === 'issued' ? (
                <>
                  <div className="summary-row">
                    <span>{t('invoices.paid')}</span>
                    <span className="mono">{money(viewing.document.paid)}</span>
                  </div>
                  <div className="summary-row">
                    <strong>{t('sales.remaining')}</strong>
                    <strong className="mono">{money(viewing.remaining)}</strong>
                  </div>
                </>
              ) : null}
            </div>
            {viewing.document.notes ? <p className="small text-2">{viewing.document.notes}</p> : null}
            {business && !business.subject_to_tva ? <InlineAlert tone="info">{t('invoices.notSubjectToTva')}</InlineAlert> : null}
            <p className="small muted">{t('invoices.legalMentions')}</p>
          </div>
        ) : null}
      </Dialog>

      <ConfirmDialog
        open={issuing !== null}
        onOpenChange={(open) => {
          if (!open) setIssuing(null)
        }}
        title={t('documents.issueTitle')}
        description={t('documents.issueDesc')}
        confirmLabel={t('documents.issue')}
        busy={busy}
        onConfirm={() => void doIssue()}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null)
        }}
        title={`${t('common.delete')} — ${deleting?.number ?? t('documents.draft')}`}
        confirmLabel={t('common.delete')}
        danger
        busy={busy}
        onConfirm={() => void doDelete()}
      />
      <Dialog
        open={creditFor !== null}
        onOpenChange={(open) => {
          if (!open) setCreditFor(null)
        }}
        title={t('documents.creditNote')}
        description={creditFor?.number ?? undefined}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreditFor(null)}>
              {t('common.cancel')}
            </Button>
            <Button loading={busy} onClick={() => void doCreditNote()}>
              {t('documents.creditNote')}
            </Button>
          </>
        }
      >
        <Field label={t('documents.notes')} htmlFor="credit-reason">
          <Textarea id="credit-reason" value={creditReason} onChange={(event) => setCreditReason(event.target.value)} />
        </Field>
      </Dialog>
    </div>
  )
}
