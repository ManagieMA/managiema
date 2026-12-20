import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, Package, Pencil, Plus, Search, Trash2, Upload, X } from 'lucide-react'
import { unwrap, type Schemas } from '@managie/api-client'
import { Badge, Button, Card, ConfirmDialog, Dialog, EmptyState, Field, IconButton, InlineAlert, Input, PageHeader, Select, Skeleton, Textarea, useToast } from '@managie/ui-web'
import { api, fetchApiBlob } from '@/lib/api'
import { errorMessage, moneyToInput, parseMoneyInput, parseQtyInput, qtyToInput, todayIsoDate } from '@/lib/format'
import { useSession } from '@/lib/session'
import { activeTaxRates, defaultTaxRateId } from '@/lib/tax'
import { downloadBlob } from '@/lib/print'
import { useI18n } from '@/lib/i18n'

type Product = Schemas['Product']
type StockLevel = Schemas['StockLevel']

const UNITS = ['piece', 'kg', 'litre', 'pack'] as const

interface FormState {
  name: string
  nameAr: string
  sku: string
  barcodes: string
  categoryId: string
  supplierId: string
  unit: string
  purchasePrice: string
  sellPrice: string
  taxRateId: string
  minStock: string
  reorderQty: string
  openingStock: string
  active: boolean
}

const EMPTY_FORM: FormState = {
  name: '',
  nameAr: '',
  sku: '',
  barcodes: '',
  categoryId: '',
  supplierId: '',
  unit: 'piece',
  purchasePrice: '0',
  sellPrice: '',
  taxRateId: '',
  minStock: '0',
  reorderQty: '0',
  openingStock: '0',
  active: true,
}

export function ProductsPage() {
  const { t, money, qty, unit } = useI18n()
  const { business } = useSession()
  const toast = useToast()
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<Product | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState<Product | null>(null)
  const [deletingBusy, setDeletingBusy] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [importText, setImportText] = useState('')
  const [importBusy, setImportBusy] = useState(false)
  const [importResult, setImportResult] = useState<{ imported: number; skipped: number; errors: { line: number; message: string }[] } | null>(null)

  const productsQuery = useQuery({ queryKey: ['products'], queryFn: async () => unwrap(await api.GET('/v1/products')) })
  const levelsQuery = useQuery({ queryKey: ['stock'], queryFn: async () => unwrap(await api.GET('/v1/stock')) })
  const categoriesQuery = useQuery({ queryKey: ['categories'], queryFn: async () => unwrap(await api.GET('/v1/categories')) })
  const suppliersQuery = useQuery({ queryKey: ['suppliers'], queryFn: async () => unwrap(await api.GET('/v1/suppliers')) })
  const ratesQuery = useQuery({ queryKey: ['tax-rates'], queryFn: async () => unwrap(await api.GET('/v1/tax-rates')) })

  const products = productsQuery.data ?? []
  const levels = useMemo(() => new Map((levelsQuery.data ?? []).map((level) => [level.product_id, level])), [levelsQuery.data])
  const categories = categoriesQuery.data ?? []
  const suppliers = suppliersQuery.data ?? []
  const rates = ratesQuery.data ?? []
  const taxDate = todayIsoDate()
  const activeRates = useMemo(() => activeTaxRates(rates, taxDate), [rates, taxDate])

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return products
      .filter((p) => !needle || p.name.toLowerCase().includes(needle) || p.sku.toLowerCase().includes(needle) || p.barcodes.some((code) => code.toLowerCase().includes(needle)))
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [products, search])

  const openCreate = () => {
    const taxRateId = defaultTaxRateId(rates, business?.subject_to_tva !== false, taxDate)
    if (!taxRateId) {
      toast.error(t('settings.noRates'))
      return
    }
    setEditing(null)
    setForm({ ...EMPTY_FORM, taxRateId })
    setFormError(null)
    setDialogOpen(true)
  }

  const openEdit = (product: Product) => {
    setEditing(product)
    setForm({
      name: product.name,
      nameAr: product.name_ar ?? '',
      sku: product.sku,
      barcodes: product.barcodes.join(', '),
      categoryId: product.category_id ?? '',
      supplierId: product.supplier_id ?? '',
      unit: product.unit,
      purchasePrice: moneyToInput(product.purchase_price),
      sellPrice: moneyToInput(product.sell_price),
      taxRateId: product.tax_rate_id,
      minStock: qtyToInput(product.min_stock_milli),
      reorderQty: qtyToInput(product.reorder_qty_milli),
      openingStock: '0',
      active: product.active,
    })
    setFormError(null)
    setDialogOpen(true)
  }

  const save = async () => {
    setFormError(null)
    const sellPrice = parseMoneyInput(form.sellPrice)
    const purchasePrice = parseMoneyInput(form.purchasePrice || '0')
    const minStock = parseQtyInput(form.minStock || '0')
    const reorderQty = parseQtyInput(form.reorderQty || '0')
    const openingStock = parseQtyInput(form.openingStock || '0')
    if (!form.name.trim()) {
      setFormError(t('products.requiredField'))
      return
    }
    if (Number.isNaN(sellPrice) || Number.isNaN(purchasePrice) || sellPrice < 0 || purchasePrice < 0) {
      setFormError(t('products.invalidPrice'))
      return
    }
    if (Number.isNaN(minStock) || Number.isNaN(reorderQty) || Number.isNaN(openingStock)) {
      setFormError(t('common.invalidValue'))
      return
    }
    if (!form.taxRateId) {
      setFormError(t('settings.noRates'))
      return
    }
    const body = {
      id: editing?.id ?? null,
      name: form.name.trim(),
      name_ar: form.nameAr.trim() || null,
      sku: form.sku.trim(),
      barcodes: form.barcodes
        .split(/[,;|\n]/)
        .map((code) => code.trim())
        .filter(Boolean),
      category_id: form.categoryId || null,
      supplier_id: form.supplierId || null,
      unit: form.unit,
      purchase_price: purchasePrice,
      sell_price: sellPrice,
      tax_rate_id: form.taxRateId,
      min_stock_milli: minStock,
      reorder_qty_milli: reorderQty,
      active: form.active,
      expiry_date: null,
      stock_milli: editing ? null : openingStock,
    }
    setSaving(true)
    try {
      if (editing) {
        unwrap(await api.PATCH('/v1/products/{id}', { params: { path: { id: editing.id } }, body }))
      } else {
        unwrap(await api.POST('/v1/products', { body }))
      }
      toast.success(t('common.saved'))
      setDialogOpen(false)
      await queryClient.invalidateQueries()
    } catch (err) {
      setFormError(errorMessage(t, err))
    } finally {
      setSaving(false)
    }
  }

  const confirmDelete = async () => {
    if (!deleting) return
    setDeletingBusy(true)
    try {
      unwrap(await api.DELETE('/v1/products/{id}', { params: { path: { id: deleting.id } } }))
      toast.success(t('common.saved'))
      setDeleting(null)
      await queryClient.invalidateQueries()
    } catch (err) {
      toast.error(errorMessage(t, err))
    } finally {
      setDeletingBusy(false)
    }
  }

  const exportCsv = async () => {
    try {
      const blob = await fetchApiBlob('/v1/products/export.csv')
      downloadBlob(blob, 'produits.csv')
    } catch (err) {
      toast.error(errorMessage(t, err))
    }
  }

  const readFile = async (file: File | undefined) => {
    if (!file) return
    if (file.size > 2_000_000) {
      toast.error(t('common.invalidValue'))
      return
    }
    setImportText(await file.text())
  }

  const runImport = async () => {
    setImportBusy(true)
    setImportResult(null)
    try {
      const result = unwrap(await api.POST('/v1/products/import', { body: importText, headers: { 'Content-Type': 'text/csv' } }))
      setImportResult(result)
      await queryClient.invalidateQueries()
    } catch (err) {
      setImportResult({ imported: 0, skipped: 0, errors: [{ line: 0, message: errorMessage(t, err) }] })
    } finally {
      setImportBusy(false)
    }
  }

  const template = 'name,name_ar,sku,barcodes,category,supplier,unit,purchase_price,sell_price,tax_rate_id,min_stock,reorder_qty,stock\nLait 1 L,حليب 1 ل,LAIT-1L,6110000000018,Épicerie,Centrale Laitière,piece,9.50,12.00,tva7,24,12,48'

  const loadError = productsQuery.error ?? levelsQuery.error
  const importRows = Math.max(0, importText.trim().split(/\r?\n/).filter((line) => line.trim().length > 0).length - 1)
  const stateBadge = (level: StockLevel | undefined) => {
    if (!level) return <Badge tone="neutral">{t('products.inStock')}</Badge>
    if (level.negative) {
      return (
        <Badge tone="danger" icon={<X className="icon" aria-hidden="true" />}>
          {t('stock.negativeWarning').split('.')[0]}
        </Badge>
      )
    }
    if (level.low_stock) {
      return (
        <Badge tone="warning" icon={<X className="icon" aria-hidden="true" />}>
          {t('products.lowStock')}
        </Badge>
      )
    }
    return <Badge tone="success">{t('products.inStock')}</Badge>
  }

  return (
    <div className="page">
      <PageHeader
        title={t('products.title')}
        description={t('products.overline')}
        actions={
          <>
            <Button variant="secondary" icon={<Download className="icon" aria-hidden="true" />} onClick={() => void exportCsv()}>
              {t('products.exportCsv')}
            </Button>
            <Button
              variant="secondary"
              icon={<Upload className="icon" aria-hidden="true" />}
              onClick={() => {
                setImportText('')
                setImportResult(null)
                setImportOpen(true)
              }}
            >
              {t('products.importCsv')}
            </Button>
            <Button icon={<Plus className="icon" aria-hidden="true" />} onClick={openCreate}>
              {t('products.new')}
            </Button>
          </>
        }
      />
      {loadError ? <InlineAlert tone="danger">{errorMessage(t, loadError)}</InlineAlert> : null}

      <Card className="card-flush">
        <div className="card-pad row-between">
          <div className="search-input grow" style={{ maxWidth: 420 }}>
            <Search className="icon" aria-hidden="true" />
            <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('products.search')} aria-label={t('products.search')} />
          </div>
          <span className="small muted">{t('products.count', { count: filtered.length })}</span>
        </div>
        <div className="table-wrap">
          {productsQuery.isLoading ? (
            <div className="card-pad stack">
              <Skeleton />
              <Skeleton />
              <Skeleton />
            </div>
          ) : filtered.length === 0 ? (
            <EmptyState icon={<Package className="icon" aria-hidden="true" />} title={t('products.noProducts')} description={t('products.noProductsHint')} action={<Button onClick={openCreate}>{t('products.new')}</Button>} />
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>{t('table.product')}</th>
                  <th>{t('table.category')}</th>
                  <th className="right">{t('table.stock')}</th>
                  <th className="right">{t('table.price')}</th>
                  <th>{t('table.state')}</th>
                  <th>
                    <span className="sr-only">{t('common.actions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((product) => {
                  const level = levels.get(product.id)
                  const category = categories.find((item) => item.id === product.category_id)
                  return (
                    <tr key={product.id}>
                      <td>
                        <strong>{product.name}</strong>
                        <div className="small muted mono">{product.sku || product.barcodes[0] || '—'}</div>
                      </td>
                      <td>{category?.name ?? t('documents.none')}</td>
                      <td className="numeric">
                        {qty(level?.quantity_milli ?? 0, product.unit)}
                        <div className="small muted">{t('table.threshold')}: {qty(product.min_stock_milli, product.unit)}</div>
                      </td>
                      <td className="numeric">{money(product.sell_price)}</td>
                      <td>{stateBadge(level)}</td>
                      <td>
                        <div className="table-actions">
                          <IconButton label={t('products.edit')} onClick={() => openEdit(product)}>
                            <Pencil className="icon" aria-hidden="true" />
                          </IconButton>
                          <IconButton label={t('common.delete')} onClick={() => setDeleting(product)}>
                            <Trash2 className="icon" aria-hidden="true" />
                          </IconButton>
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

      <Dialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={editing ? t('products.edit') : t('products.new')}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDialogOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button loading={saving} onClick={() => void save()}>
              {t('common.save')}
            </Button>
          </>
        }
      >
        {formError ? <InlineAlert tone="danger">{formError}</InlineAlert> : null}
        <div className="form-grid">
          <Field label={t('products.nameFr')} htmlFor="p-name" required>
            <Input id="p-name" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} autoFocus />
          </Field>
          <Field label={t('products.nameAr')} htmlFor="p-name-ar">
            <Input id="p-name-ar" dir="rtl" value={form.nameAr} onChange={(event) => setForm({ ...form, nameAr: event.target.value })} />
          </Field>
          <Field label={t('products.sku')} htmlFor="p-sku">
            <Input id="p-sku" value={form.sku} onChange={(event) => setForm({ ...form, sku: event.target.value })} />
          </Field>
          <Field label={t('products.barcodes')} htmlFor="p-barcodes" hint={t('products.barcodeHint')}>
            <Input id="p-barcodes" value={form.barcodes} onChange={(event) => setForm({ ...form, barcodes: event.target.value })} placeholder="6110000000018, 6110000000025" />
          </Field>
          <Field label={t('products.category')} htmlFor="p-category">
            <Select id="p-category" value={form.categoryId} onChange={(event) => setForm({ ...form, categoryId: event.target.value })}>
              <option value="">{t('documents.none')}</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('products.supplier')} htmlFor="p-supplier">
            <Select id="p-supplier" value={form.supplierId} onChange={(event) => setForm({ ...form, supplierId: event.target.value })}>
              <option value="">{t('documents.none')}</option>
              {suppliers.map((supplier) => (
                <option key={supplier.id} value={supplier.id}>
                  {supplier.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('products.unit')} htmlFor="p-unit">
            <Select id="p-unit" value={form.unit} onChange={(event) => setForm({ ...form, unit: event.target.value })}>
              {UNITS.map((value) => (
                <option key={value} value={value}>
                  {unit(value)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('products.tva')} htmlFor="p-tax">
            <Select id="p-tax" value={form.taxRateId} onChange={(event) => setForm({ ...form, taxRateId: event.target.value })}>
              {activeRates.map((rate) => (
                <option key={rate.id} value={rate.id}>
                  {rate.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={`${t('products.buyPrice')} (DH)`} htmlFor="p-buy">
            <Input id="p-buy" inputMode="decimal" value={form.purchasePrice} onChange={(event) => setForm({ ...form, purchasePrice: event.target.value })} />
          </Field>
          <Field label={`${t('products.sellPrice')} (DH)`} htmlFor="p-sell" required>
            <Input id="p-sell" inputMode="decimal" value={form.sellPrice} onChange={(event) => setForm({ ...form, sellPrice: event.target.value })} />
          </Field>
          <Field label={t('products.minStock')} htmlFor="p-min">
            <Input id="p-min" inputMode="decimal" value={form.minStock} onChange={(event) => setForm({ ...form, minStock: event.target.value })} />
          </Field>
          <Field label={t('products.reorderQty')} htmlFor="p-reorder">
            <Input id="p-reorder" inputMode="decimal" value={form.reorderQty} onChange={(event) => setForm({ ...form, reorderQty: event.target.value })} />
          </Field>
          {!editing ? (
            <Field label={t('products.initialStock')} htmlFor="p-stock">
              <Input id="p-stock" inputMode="decimal" value={form.openingStock} onChange={(event) => setForm({ ...form, openingStock: event.target.value })} />
            </Field>
          ) : null}
          <label className="checkbox-row">
            <input type="checkbox" checked={form.active} onChange={(event) => setForm({ ...form, active: event.target.checked })} />
            <span>{t('products.active')}</span>
          </label>
        </div>
      </Dialog>

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null)
        }}
        title={`${t('common.delete')} — ${deleting?.name ?? ''}`}
        confirmLabel={t('common.delete')}
        danger
        busy={deletingBusy}
        onConfirm={() => void confirmDelete()}
      />

      <Dialog
        open={importOpen}
        onOpenChange={setImportOpen}
        title={t('products.importCsv')}
        description={t('products.templateCsv')}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setImportText(template)}>
              {t('products.templateCsv')}
            </Button>
            <Button loading={importBusy} onClick={() => void runImport()} disabled={!importText.trim()}>
              {t('products.importConfirm', { count: importRows })}
            </Button>
          </>
        }
      >
        <Field label={t('products.pasteCsv')} htmlFor="import-csv">
          <Textarea id="import-csv" value={importText} onChange={(event) => setImportText(event.target.value)} rows={8} className="mono" />
        </Field>
        <Field label="CSV" htmlFor="import-file">
          <input
            id="import-file"
            type="file"
            accept=".csv,text/csv,text/plain"
            onChange={(event) => {
              void readFile(event.target.files?.[0])
            }}
          />
        </Field>
        {importResult ? (
          <div className="stack">
            <InlineAlert tone={importResult.errors.length > 0 ? 'warning' : 'success'}>
              {t('products.importDone', { count: importResult.imported })} (+{importResult.skipped})
            </InlineAlert>
            {importResult.errors.length > 0 ? (
              <div className="code-block">
                {importResult.errors.slice(0, 20).map((err, index) => (
                  <div key={index}>
                    #{err.line}: {err.message}
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </Dialog>
    </div>
  )
}
