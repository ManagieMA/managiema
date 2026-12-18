import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CreditCard, MessageCircle, Pencil, Plus, Search, Trash2, Users } from 'lucide-react'
import { unwrap, type Schemas } from '@managie/api-client'
import { Badge, Button, Card, ConfirmDialog, Dialog, EmptyState, Field, IconButton, InlineAlert, Input, PageHeader, Select, Skeleton, useToast } from '@managie/ui-web'
import { api } from '@/lib/api'
import { errorMessage, methodLabel, moneyToInput, parseMoneyInput, whatsappLink } from '@/lib/format'
import { useI18n } from '@/lib/i18n'

type Customer = Schemas['Customer']

const PAY_METHODS = ['cash', 'card', 'cheque', 'transfer', 'mobile_wallet', 'bill_of_exchange'] as const

interface CustomerForm {
  name: string
  phone: string
  email: string
  city: string
  address: string
  ice: string
  ifNumber: string
  rc: string
  creditLimit: string
}

const EMPTY: CustomerForm = { name: '', phone: '', email: '', city: '', address: '', ice: '', ifNumber: '', rc: '', creditLimit: '0' }

export function CustomersPage() {
  const { t, money } = useI18n()
  const toast = useToast()
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<Customer | null>(null)
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState<CustomerForm>(EMPTY)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState<Customer | null>(null)
  const [busy, setBusy] = useState(false)

  const [payOpen, setPayOpen] = useState(false)
  const [payCustomerId, setPayCustomerId] = useState('')
  const [payAmount, setPayAmount] = useState('')
  const [payMethod, setPayMethod] = useState<string>('cash')
  const [payReference, setPayReference] = useState('')
  const [payNote, setPayNote] = useState('')
  const [payError, setPayError] = useState<string | null>(null)

  const query = useQuery({ queryKey: ['customers'], queryFn: async () => unwrap(await api.GET('/v1/customers')) })
  const customers = query.data ?? []
  const list = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return customers
      .filter((item) => !needle || item.name.toLowerCase().includes(needle) || (item.phone ?? '').includes(needle) || (item.city ?? '').toLowerCase().includes(needle))
      .slice()
      .sort((a, b) => b.overdue - a.overdue || b.balance - a.balance || a.name.localeCompare(b.name))
  }, [customers, search])

  const openCreate = () => {
    setEditing(null)
    setForm(EMPTY)
    setFormError(null)
    setOpen(true)
  }
  const openEdit = (item: Customer) => {
    setEditing(item)
    setForm({
      name: item.name,
      phone: item.phone ?? '',
      email: item.email ?? '',
      city: item.city ?? '',
      address: item.address ?? '',
      ice: item.ice ?? '',
      ifNumber: item.if_number ?? '',
      rc: item.rc ?? '',
      creditLimit: moneyToInput(item.credit_limit),
    })
    setFormError(null)
    setOpen(true)
  }

  const save = async () => {
    setFormError(null)
    const limit = parseMoneyInput(form.creditLimit || '0')
    if (!form.name.trim()) {
      setFormError(t('products.requiredField'))
      return
    }
    if (Number.isNaN(limit) || limit < 0) {
      setFormError(t('common.invalidValue'))
      return
    }
    if (form.ice.trim() && !/^\d{15}$/.test(form.ice.trim())) {
      setFormError(t('customers.ice') + ' (15)')
      return
    }
    setSaving(true)
    try {
      const body = {
        id: editing?.id ?? null,
        name: form.name.trim(),
        ice: form.ice.trim() || null,
        if_number: form.ifNumber.trim() || null,
        rc: form.rc.trim() || null,
        address: form.address.trim() || null,
        city: form.city.trim() || null,
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
        credit_limit: limit,
      }
      unwrap(await api.POST('/v1/customers', { body }))
      toast.success(t('common.saved'))
      setOpen(false)
      await queryClient.invalidateQueries()
    } catch (err) {
      setFormError(errorMessage(t, err))
    } finally {
      setSaving(false)
    }
  }

  const remove = async () => {
    if (!deleting) return
    setBusy(true)
    try {
      unwrap(await api.DELETE('/v1/customers/{id}', { params: { path: { id: deleting.id } } }))
      toast.success(t('common.saved'))
      setDeleting(null)
      await queryClient.invalidateQueries()
    } catch (err) {
      toast.error(errorMessage(t, err))
    } finally {
      setBusy(false)
    }
  }

  const openPayment = (customer?: Customer) => {
    setPayCustomerId(customer?.id ?? '')
    setPayAmount(customer && customer.balance > 0 ? moneyToInput(customer.balance) : '')
    setPayMethod('cash')
    setPayReference('')
    setPayNote('')
    setPayError(null)
    setPayOpen(true)
  }

  const submitPayment = async () => {
    setPayError(null)
    const amount = parseMoneyInput(payAmount)
    if (!payCustomerId) {
      setPayError(t('customers.emptyHint'))
      return
    }
    if (Number.isNaN(amount) || amount <= 0) {
      setPayError(t('common.invalidValue'))
      return
    }
    setBusy(true)
    try {
      const result = unwrap(
        await api.POST('/v1/payments', {
          body: { customer_id: payCustomerId, amount, method: payMethod, reference: payReference.trim() || null, note: payNote.trim() || null },
        }),
      )
      toast.success(`${t('customers.paymentDone')} · ${t('customers.balance')}: ${money(result.customer_balance)}`)
      setPayOpen(false)
      await queryClient.invalidateQueries()
    } catch (err) {
      setPayError(errorMessage(t, err))
    } finally {
      setBusy(false)
    }
  }

  const paySelected = customers.find((c) => c.id === payCustomerId) ?? null

  return (
    <div className="page">
      <PageHeader
        title={t('customers.title')}
        description={t('customers.overline')}
        actions={
          <>
            <Button variant="secondary" icon={<CreditCard className="icon" aria-hidden="true" />} onClick={() => openPayment()}>
              {t('customers.collectPayment')}
            </Button>
            <Button icon={<Plus className="icon" aria-hidden="true" />} onClick={openCreate}>
              {t('customers.new')}
            </Button>
          </>
        }
      />
      {query.error ? <InlineAlert tone="danger">{errorMessage(t, query.error)}</InlineAlert> : null}
      <Card className="card-flush">
        <div className="card-pad">
          <div className="search-input" style={{ maxWidth: 380 }}>
            <Search className="icon" aria-hidden="true" />
            <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('customers.search')} aria-label={t('customers.search')} />
          </div>
        </div>
        <div className="table-wrap">
          {query.isLoading ? (
            <div className="card-pad stack">
              <Skeleton />
              <Skeleton />
              <Skeleton />
            </div>
          ) : list.length === 0 ? (
            <EmptyState icon={<Users className="icon" aria-hidden="true" />} title={t('customers.empty')} description={t('customers.emptyHint')} action={<Button onClick={openCreate}>{t('customers.new')}</Button>} />
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>{t('table.client')}</th>
                  <th>{t('table.phone')}</th>
                  <th className="right">{t('customers.balance')}</th>
                  <th className="right">{t('customers.creditLimit')}</th>
                  <th>{t('table.state')}</th>
                  <th>
                    <span className="sr-only">{t('common.actions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.map((customer) => (
                  <tr key={customer.id}>
                    <td>
                      <strong>{customer.name}</strong>
                      <div className="small muted">{[customer.city, customer.ice].filter(Boolean).join(' · ') || '—'}</div>
                    </td>
                    <td className="mono">{customer.phone ?? '—'}</td>
                    <td className="numeric">
                      <strong>{money(customer.balance)}</strong>
                    </td>
                    <td className="numeric">{customer.credit_limit > 0 ? money(customer.credit_limit) : '—'}</td>
                    <td>
                      {customer.overdue > 0 ? (
                        <Badge tone="danger">{t('customers.overdue')}</Badge>
                      ) : customer.balance > 0 ? (
                        <Badge tone="warning">{t('status.pending')}</Badge>
                      ) : (
                        <Badge tone="success">{t('status.paid')}</Badge>
                      )}
                    </td>
                    <td>
                      <div className="table-actions">
                        {customer.phone && customer.balance > 0 ? (
                          <IconButton
                            label={t('customers.remindWhatsApp')}
                            onClick={() =>
                              window.open(
                                whatsappLink(customer.phone, t('customers.whatsappReminder', { name: customer.name, amount: money(customer.balance) })),
                                '_blank',
                                'noopener,noreferrer',
                              )
                            }
                          >
                            <MessageCircle className="icon" aria-hidden="true" />
                          </IconButton>
                        ) : null}
                        <IconButton label={t('customers.collectPayment')} onClick={() => openPayment(customer)}>
                          <span className="mono small" style={{ fontWeight: 700 }}>
                            +DH
                          </span>
                        </IconButton>
                        <IconButton label={t('common.edit')} onClick={() => openEdit(customer)}>
                          <Pencil className="icon" aria-hidden="true" />
                        </IconButton>
                        <IconButton label={t('common.delete')} onClick={() => setDeleting(customer)}>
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

      {/* Customer dialog */}
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={editing ? t('common.edit') : t('customers.new')}
        size="lg"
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
        {formError ? <InlineAlert tone="danger">{formError}</InlineAlert> : null}
        <div className="form-grid">
          <Field label={t('customers.name')} htmlFor="c-name" required className="span-2">
            <Input id="c-name" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} autoFocus />
          </Field>
          <Field label={t('table.phone')} htmlFor="c-phone">
            <Input id="c-phone" type="tel" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} placeholder="+212..." />
          </Field>
          <Field label={t('settings.email')} htmlFor="c-email">
            <Input id="c-email" type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
          </Field>
          <Field label={t('table.city')} htmlFor="c-city">
            <Input id="c-city" value={form.city} onChange={(event) => setForm({ ...form, city: event.target.value })} />
          </Field>
          <Field label={t('settings.address')} htmlFor="c-address">
            <Input id="c-address" value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} />
          </Field>
          <Field label={t('customers.ice')} htmlFor="c-ice">
            <Input id="c-ice" inputMode="numeric" value={form.ice} onChange={(event) => setForm({ ...form, ice: event.target.value })} />
          </Field>
          <Field label={t('settings.ifNumber')} htmlFor="c-if">
            <Input id="c-if" value={form.ifNumber} onChange={(event) => setForm({ ...form, ifNumber: event.target.value })} />
          </Field>
          <Field label={t('settings.rc')} htmlFor="c-rc">
            <Input id="c-rc" value={form.rc} onChange={(event) => setForm({ ...form, rc: event.target.value })} />
          </Field>
          <Field label={`${t('customers.creditLimit')} (DH)`} htmlFor="c-limit" hint="0 = illimité">
            <Input id="c-limit" inputMode="decimal" value={form.creditLimit} onChange={(event) => setForm({ ...form, creditLimit: event.target.value })} />
          </Field>
        </div>
      </Dialog>

      {/* Payment dialog */}
      <Dialog
        open={payOpen}
        onOpenChange={setPayOpen}
        title={t('customers.collectPayment')}
        description={t('customers.allocate')}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setPayOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button loading={busy} onClick={() => void submitPayment()}>
              {t('customers.collectPayment')}
            </Button>
          </>
        }
      >
        {payError ? <InlineAlert tone="danger">{payError}</InlineAlert> : null}
        <Field label={t('pos.customer')} htmlFor="pay-customer" required>
          <Select id="pay-customer" value={payCustomerId} onChange={(event) => setPayCustomerId(event.target.value)}>
            <option value="">—</option>
            {customers.map((customer) => (
              <option key={customer.id} value={customer.id}>
                {customer.name}
                {customer.balance > 0 ? ` · ${money(customer.balance)}` : ''}
              </option>
            ))}
          </Select>
        </Field>
        {paySelected ? (
          <div className="totals-box">
            <div className="summary-row">
              <span>{t('customers.balance')}</span>
              <strong className="mono">{money(paySelected.balance)}</strong>
            </div>
            <div className="summary-row">
              <span>{t('customers.creditLimit')}</span>
              <span className="mono">{paySelected.credit_limit > 0 ? money(paySelected.credit_limit) : '—'}</span>
            </div>
          </div>
        ) : null}
        <div className="form-grid">
          <Field label={`${t('customers.amount')} (DH)`} htmlFor="pay-amount" required>
            <Input id="pay-amount" inputMode="decimal" value={payAmount} onChange={(event) => setPayAmount(event.target.value)} />
          </Field>
          <Field label={t('pos.paymentMethod')} htmlFor="pay-method">
            <Select id="pay-method" value={payMethod} onChange={(event) => setPayMethod(event.target.value)}>
              {PAY_METHODS.map((method) => (
                <option key={method} value={method}>
                  {methodLabel(t, method)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('table.reference')} htmlFor="pay-ref">
            <Input id="pay-ref" value={payReference} onChange={(event) => setPayReference(event.target.value)} />
          </Field>
          <Field label={t('documents.notes')} htmlFor="pay-note">
            <Input id="pay-note" value={payNote} onChange={(event) => setPayNote(event.target.value)} />
          </Field>
        </div>
      </Dialog>

      <ConfirmDialog open={deleting !== null} onOpenChange={(value) => !value && setDeleting(null)} title={`${t('common.delete')} — ${deleting?.name ?? ''}`} confirmLabel={t('common.delete')} danger busy={busy} onConfirm={() => void remove()} />
    </div>
  )
}
