import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus, Search, Tags, Trash2, Truck } from 'lucide-react'
import { unwrap, type Schemas } from '@managie/api-client'
import { Button, Card, ConfirmDialog, Dialog, EmptyState, Field, IconButton, InlineAlert, Input, PageHeader, Skeleton, useToast } from '@managie/ui-web'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/format'
import { useI18n } from '@/lib/i18n'

type Category = Schemas['Category']
type Supplier = Schemas['Supplier']

export function CategoriesPage() {
  const { t } = useI18n()
  const toast = useToast()
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<Category | null>(null)
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [nameAr, setNameAr] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState<Category | null>(null)
  const [busy, setBusy] = useState(false)

  const query = useQuery({ queryKey: ['categories'], queryFn: async () => unwrap(await api.GET('/v1/categories')) })
  const list = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return (query.data ?? []).filter((item) => !needle || item.name.toLowerCase().includes(needle)).slice().sort((a, b) => a.name.localeCompare(b.name))
  }, [query.data, search])

  const openCreate = () => {
    setEditing(null)
    setName('')
    setNameAr('')
    setError(null)
    setOpen(true)
  }
  const openEdit = (item: Category) => {
    setEditing(item)
    setName(item.name)
    setNameAr(item.name_ar ?? '')
    setError(null)
    setOpen(true)
  }
  const save = async () => {
    if (!name.trim()) {
      setError(t('products.requiredField'))
      return
    }
    setSaving(true)
    try {
      const body = { name: name.trim(), name_ar: nameAr.trim() || null }
      if (editing) unwrap(await api.PATCH('/v1/categories/{id}', { params: { path: { id: editing.id } }, body }))
      else unwrap(await api.POST('/v1/categories', { body }))
      toast.success(t('common.saved'))
      setOpen(false)
      await queryClient.invalidateQueries()
    } catch (err) {
      setError(errorMessage(t, err))
    } finally {
      setSaving(false)
    }
  }
  const remove = async () => {
    if (!deleting) return
    setBusy(true)
    try {
      unwrap(await api.DELETE('/v1/categories/{id}', { params: { path: { id: deleting.id } } }))
      toast.success(t('common.saved'))
      setDeleting(null)
      await queryClient.invalidateQueries()
    } catch (err) {
      toast.error(errorMessage(t, err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page">
      <PageHeader
        title={t('nav.categories')}
        actions={
          <Button icon={<Plus className="icon" aria-hidden="true" />} onClick={openCreate}>
            {t('common.create')}
          </Button>
        }
      />
      {query.error ? <InlineAlert tone="danger">{errorMessage(t, query.error)}</InlineAlert> : null}
      <Card className="card-flush">
        <div className="card-pad">
          <div className="search-input" style={{ maxWidth: 380 }}>
            <Search className="icon" aria-hidden="true" />
            <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('common.search')} aria-label={t('common.search')} />
          </div>
        </div>
        <div className="table-wrap">
          {query.isLoading ? (
            <div className="card-pad stack">
              <Skeleton />
              <Skeleton />
            </div>
          ) : list.length === 0 ? (
            <EmptyState icon={<Tags className="icon" aria-hidden="true" />} title={t('common.emptyTitle')} description={t('common.emptyMessage')} />
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>{t('products.category')}</th>
                  <th>{t('products.nameAr')}</th>
                  <th>
                    <span className="sr-only">{t('common.actions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <strong>{item.name}</strong>
                    </td>
                    <td dir="rtl" style={{ textAlign: 'start' }}>
                      {item.name_ar ?? '—'}
                    </td>
                    <td>
                      <div className="table-actions">
                        <IconButton label={t('common.edit')} onClick={() => openEdit(item)}>
                          <Pencil className="icon" aria-hidden="true" />
                        </IconButton>
                        <IconButton label={t('common.delete')} onClick={() => setDeleting(item)}>
                          <Trash2 className="icon" aria-hidden="true" />
                        </IconButton>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Card>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={editing ? t('common.edit') : t('common.create')}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button loading={saving} onClick={() => void save()}>
              {t('common.save')}
            </Button>
          </>
        }
      >
        {error ? <InlineAlert tone="danger">{error}</InlineAlert> : null}
        <Field label={t('products.category')} htmlFor="cat-name" required>
          <Input id="cat-name" value={name} onChange={(event) => setName(event.target.value)} autoFocus />
        </Field>
        <Field label={t('products.nameAr')} htmlFor="cat-ar">
          <Input id="cat-ar" dir="rtl" value={nameAr} onChange={(event) => setNameAr(event.target.value)} />
        </Field>
      </Dialog>
      <ConfirmDialog open={deleting !== null} onOpenChange={(value) => !value && setDeleting(null)} title={t('common.delete')} confirmLabel={t('common.delete')} danger busy={busy} onConfirm={() => void remove()} />
    </div>
  )
}

interface SupplierForm {
  name: string
  city: string
  phone: string
  email: string
  ice: string
}

const EMPTY_SUPPLIER: SupplierForm = { name: '', city: '', phone: '', email: '', ice: '' }

export function SuppliersPage() {
  const { t } = useI18n()
  const toast = useToast()
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<Supplier | null>(null)
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState<SupplierForm>(EMPTY_SUPPLIER)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState<Supplier | null>(null)
  const [busy, setBusy] = useState(false)

  const query = useQuery({ queryKey: ['suppliers'], queryFn: async () => unwrap(await api.GET('/v1/suppliers')) })
  const list = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return (query.data ?? []).filter((item) => !needle || item.name.toLowerCase().includes(needle) || (item.city ?? '').toLowerCase().includes(needle)).slice().sort((a, b) => a.name.localeCompare(b.name))
  }, [query.data, search])

  const openCreate = () => {
    setEditing(null)
    setForm(EMPTY_SUPPLIER)
    setError(null)
    setOpen(true)
  }
  const openEdit = (item: Supplier) => {
    setEditing(item)
    setForm({ name: item.name, city: item.city ?? '', phone: item.phone ?? '', email: item.email ?? '', ice: item.ice ?? '' })
    setError(null)
    setOpen(true)
  }
  const save = async () => {
    if (!form.name.trim()) {
      setError(t('products.requiredField'))
      return
    }
    if (form.ice.trim() && !/^\d{15}$/.test(form.ice.trim())) {
      setError(t('settings.ice') + ' (15)')
      return
    }
    setSaving(true)
    try {
      const body = { name: form.name.trim(), city: form.city.trim() || null, phone: form.phone.trim() || null, email: form.email.trim() || null, ice: form.ice.trim() || null }
      if (editing) unwrap(await api.PATCH('/v1/suppliers/{id}', { params: { path: { id: editing.id } }, body }))
      else unwrap(await api.POST('/v1/suppliers', { body }))
      toast.success(t('common.saved'))
      setOpen(false)
      await queryClient.invalidateQueries()
    } catch (err) {
      setError(errorMessage(t, err))
    } finally {
      setSaving(false)
    }
  }
  const remove = async () => {
    if (!deleting) return
    setBusy(true)
    try {
      unwrap(await api.DELETE('/v1/suppliers/{id}', { params: { path: { id: deleting.id } } }))
      toast.success(t('common.saved'))
      setDeleting(null)
      await queryClient.invalidateQueries()
    } catch (err) {
      toast.error(errorMessage(t, err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page">
      <PageHeader
        title={t('nav.suppliers')}
        actions={
          <Button icon={<Plus className="icon" aria-hidden="true" />} onClick={openCreate}>
            {t('common.create')}
          </Button>
        }
      />
      {query.error ? <InlineAlert tone="danger">{errorMessage(t, query.error)}</InlineAlert> : null}
      <Card className="card-flush">
        <div className="card-pad">
          <div className="search-input" style={{ maxWidth: 380 }}>
            <Search className="icon" aria-hidden="true" />
            <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('common.search')} aria-label={t('common.search')} />
          </div>
        </div>
        <div className="table-wrap">
          {query.isLoading ? (
            <div className="card-pad stack">
              <Skeleton />
              <Skeleton />
            </div>
          ) : list.length === 0 ? (
            <EmptyState icon={<Truck className="icon" aria-hidden="true" />} title={t('common.emptyTitle')} description={t('common.emptyMessage')} />
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>{t('table.supplier')}</th>
                  <th>{t('table.city')}</th>
                  <th>{t('table.phone')}</th>
                  <th>
                    <span className="sr-only">{t('common.actions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <strong>{item.name}</strong>
                      {item.email ? <div className="small muted">{item.email}</div> : null}
                    </td>
                    <td>{item.city ?? '—'}</td>
                    <td className="mono">{item.phone ?? '—'}</td>
                    <td>
                      <div className="table-actions">
                        <IconButton label={t('common.edit')} onClick={() => openEdit(item)}>
                          <Pencil className="icon" aria-hidden="true" />
                        </IconButton>
                        <IconButton label={t('common.delete')} onClick={() => setDeleting(item)}>
                          <Trash2 className="icon" aria-hidden="true" />
                        </IconButton>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Card>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={editing ? t('common.edit') : t('common.create')}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button loading={saving} onClick={() => void save()}>
              {t('common.save')}
            </Button>
          </>
        }
      >
        {error ? <InlineAlert tone="danger">{error}</InlineAlert> : null}
        <div className="form-grid">
          <Field label={t('customers.name')} htmlFor="sup-name" required className="span-2">
            <Input id="sup-name" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} autoFocus />
          </Field>
          <Field label={t('table.city')} htmlFor="sup-city">
            <Input id="sup-city" value={form.city} onChange={(event) => setForm({ ...form, city: event.target.value })} />
          </Field>
          <Field label={t('table.phone')} htmlFor="sup-phone">
            <Input id="sup-phone" type="tel" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} placeholder="+212..." />
          </Field>
          <Field label={t('settings.email')} htmlFor="sup-email">
            <Input id="sup-email" type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
          </Field>
          <Field label={t('customers.ice')} htmlFor="sup-ice">
            <Input id="sup-ice" inputMode="numeric" value={form.ice} onChange={(event) => setForm({ ...form, ice: event.target.value })} />
          </Field>
        </div>
      </Dialog>
      <ConfirmDialog open={deleting !== null} onOpenChange={(value) => !value && setDeleting(null)} title={t('common.delete')} confirmLabel={t('common.delete')} danger busy={busy} onConfirm={() => void remove()} />
    </div>
  )
}
