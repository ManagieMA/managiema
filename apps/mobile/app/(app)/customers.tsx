import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CreditCard, MessageCircle, Pencil, Plus, Search, Trash2, Users } from 'lucide-react-native'
import { Linking, View } from 'react-native'
import { unwrap, type Schemas } from '@managie/api-client'
import {
  Badge,
  Button,
  Card,
  Dialog,
  EmptyState,
  IconButton,
  InlineAlert,
  LoadingState,
  Page,
  SelectField,
  TextField,
  Txt,
  useToast,
} from '@/components/ui'
import { api } from '@/lib/api'
import { errorMessage, methodLabel, moneyToInput, parseMoneyInput, whatsappLink } from '@/lib/format'
import { useI18n } from '@/state/i18n'
import { useAppTheme } from '@/state/theme'

type Customer = Schemas['Customer']
type CustomerInput = Schemas['CustomerInput']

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

export default function CustomersScreen() {
  const { t, money } = useI18n()
  const { colors, spacing } = useAppTheme()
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
  const [payMethod, setPayMethod] = useState('cash')
  const [payReference, setPayReference] = useState('')
  const [payNote, setPayNote] = useState('')
  const [payError, setPayError] = useState<string | null>(null)

  const query = useQuery({
    queryKey: ['customers'],
    queryFn: async () => unwrap(await api.GET('/v1/customers')),
  })
  const customers = useMemo<Customer[]>(() => query.data ?? [], [query.data])
  const list = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return customers
      .filter(
        (item) =>
          !needle ||
          item.name.toLowerCase().includes(needle) ||
          (item.phone ?? '').includes(needle) ||
          (item.city ?? '').toLowerCase().includes(needle),
      )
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
      setFormError(`${t('customers.ice')} (15)`)
      return
    }
    setSaving(true)
    try {
      const body: CustomerInput = {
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
          body: {
            customer_id: payCustomerId,
            amount,
            method: payMethod,
            reference: payReference.trim() || null,
            note: payNote.trim() || null,
          },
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

  const paySelected = customers.find((customer) => customer.id === payCustomerId) ?? null
  const update = (patch: Partial<CustomerForm>) => setForm((current) => ({ ...current, ...patch }))

  return (
    <Page
      title={t('customers.title')}
      subtitle={t('customers.overline')}
      overline={t('nav.customers')}
      back
      right={<Button label={t('customers.new')} size="sm" icon={<Plus size={15} color={colors.onPrimary} />} onPress={openCreate} />}
    >
      {query.error ? <InlineAlert tone="danger">{errorMessage(t, query.error)}</InlineAlert> : null}

      <View style={{ flexDirection: 'row', gap: spacing[2] }}>
        <View style={{ flex: 1 }}>
          <Button
            label={t('customers.collectPayment')}
            variant="secondary"
            icon={<CreditCard size={15} color={colors.text} />}
            onPress={() => openPayment()}
            fullWidth
          />
        </View>
      </View>

      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Search size={16} color={colors.textMuted} />
          <View style={{ flex: 1 }}>
            <TextField
              value={search}
              onChangeText={setSearch}
              placeholder={t('customers.search')}
              autoCapitalize="none"
              autoCorrect={false}
              style={{ minHeight: 42, paddingVertical: 8 }}
            />
          </View>
        </View>
      </Card>

      {query.isLoading ? <LoadingState label={t('common.loading')} /> : null}
      {!query.isLoading && list.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Users size={22} color={colors.primary} />}
            title={t('customers.empty')}
            description={t('customers.emptyHint')}
            action={<Button label={t('customers.new')} onPress={openCreate} />}
          />
        </Card>
      ) : null}

      <View style={{ gap: spacing[3] }}>
        {list.map((customer) => (
          <Card key={customer.id} style={{ gap: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Txt size={15} weight="700" numberOfLines={1}>
                  {customer.name}
                </Txt>
                <Txt variant="tiny" numberOfLines={1}>
                  {[customer.phone, customer.city, customer.ice].filter(Boolean).join(' · ') || '—'}
                </Txt>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 4 }}>
                <Txt size={15} weight="700" mono>
                  {money(customer.balance)}
                </Txt>
                {customer.overdue > 0 ? (
                  <Badge label={t('customers.overdue')} tone="danger" />
                ) : customer.balance > 0 ? (
                  <Badge label={t('status.pending')} tone="warning" />
                ) : (
                  <Badge label={t('status.paid')} tone="success" />
                )}
              </View>
            </View>
            {customer.credit_limit > 0 ? (
              <Txt variant="tiny">
                {t('customers.creditLimit')}: {money(customer.credit_limit)}
              </Txt>
            ) : null}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4 }}>
              {customer.phone && customer.balance > 0 ? (
                <IconButton
                  label={t('customers.remindWhatsApp')}
                  icon={<MessageCircle size={17} color={colors.link} />}
                  onPress={() =>
                    void Linking.openURL(
                      whatsappLink(customer.phone, t('customers.whatsappReminder', { name: customer.name, amount: money(customer.balance) })),
                    ).catch(() => undefined)
                  }
                />
              ) : null}
              <IconButton label={t('customers.collectPayment')} icon={<Txt size={14} weight="700" color={colors.primary}>+DH</Txt>} onPress={() => openPayment(customer)} />
              <IconButton label={t('common.edit')} icon={<Pencil size={16} color={colors.text} />} onPress={() => openEdit(customer)} />
              <IconButton label={t('common.delete')} icon={<Trash2 size={16} color={colors.danger} />} onPress={() => setDeleting(customer)} />
            </View>
          </Card>
        ))}
      </View>

      <Dialog
        visible={open}
        title={editing ? t('common.edit') : t('customers.new')}
        onClose={() => setOpen(false)}
        footer={
          <>
            <Button label={t('common.cancel')} variant="secondary" onPress={() => setOpen(false)} />
            <Button label={t('common.save')} loading={saving} onPress={() => void save()} />
          </>
        }
      >
        {formError ? <InlineAlert tone="danger">{formError}</InlineAlert> : null}
        <TextField label={t('customers.name')} value={form.name} onChangeText={(value) => update({ name: value })} required />
        <TextField label={t('table.phone')} value={form.phone} onChangeText={(value) => update({ phone: value })} keyboardType="phone-pad" placeholder="+212..." />
        <TextField label={t('settings.email')} value={form.email} onChangeText={(value) => update({ email: value })} keyboardType="email-address" autoCapitalize="none" />
        <TextField label={t('table.city')} value={form.city} onChangeText={(value) => update({ city: value })} />
        <TextField label={t('settings.address')} value={form.address} onChangeText={(value) => update({ address: value })} />
        <TextField label={t('customers.ice')} value={form.ice} onChangeText={(value) => update({ ice: value })} keyboardType="number-pad" maxLength={15} />
        <TextField label={t('settings.ifNumber')} value={form.ifNumber} onChangeText={(value) => update({ ifNumber: value })} />
        <TextField label={t('settings.rc')} value={form.rc} onChangeText={(value) => update({ rc: value })} />
        <TextField label={`${t('customers.creditLimit')} (DH)`} value={form.creditLimit} onChangeText={(value) => update({ creditLimit: value })} keyboardType="decimal-pad" hint="0 = illimité" />
      </Dialog>

      <Dialog
        visible={payOpen}
        title={t('customers.collectPayment')}
        description={t('customers.allocate')}
        onClose={() => setPayOpen(false)}
        footer={
          <>
            <Button label={t('common.cancel')} variant="secondary" onPress={() => setPayOpen(false)} />
            <Button label={t('customers.collectPayment')} loading={busy} onPress={() => void submitPayment()} />
          </>
        }
      >
        {payError ? <InlineAlert tone="danger">{payError}</InlineAlert> : null}
        <SelectField
          label={t('pos.customer')}
          value={payCustomerId}
          options={[
            { value: '', label: '—' },
            ...customers.map((customer) => ({
              value: customer.id,
              label: customer.balance > 0 ? `${customer.name} · ${money(customer.balance)}` : customer.name,
            })),
          ]}
          onChange={setPayCustomerId}
          required
        />
        {paySelected ? (
          <View style={{ gap: 6, padding: spacing[3], borderRadius: 14, backgroundColor: colors.surfaceAlt }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Txt variant="small">{t('customers.balance')}</Txt>
              <Txt size={13} weight="700" mono>
                {money(paySelected.balance)}
              </Txt>
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Txt variant="small">{t('customers.creditLimit')}</Txt>
              <Txt size={13} mono>
                {paySelected.credit_limit > 0 ? money(paySelected.credit_limit) : '—'}
              </Txt>
            </View>
          </View>
        ) : null}
        <TextField label={`${t('customers.amount')} (DH)`} value={payAmount} onChangeText={setPayAmount} keyboardType="decimal-pad" required />
        <SelectField
          label={t('pos.paymentMethod')}
          value={payMethod}
          options={PAY_METHODS.map((method) => ({ value: method, label: methodLabel(t, method) }))}
          onChange={setPayMethod}
        />
        <TextField label={t('table.reference')} value={payReference} onChangeText={setPayReference} />
        <TextField label={t('documents.notes')} value={payNote} onChangeText={setPayNote} />
      </Dialog>

      <Dialog
        visible={deleting !== null}
        title={`${t('common.delete')} — ${deleting?.name ?? ''}`}
        onClose={() => setDeleting(null)}
        footer={
          <>
            <Button label={t('common.cancel')} variant="secondary" onPress={() => setDeleting(null)} />
            <Button label={t('common.delete')} variant="danger" loading={busy} onPress={() => void remove()} />
          </>
        }
      >
        <Txt variant="small">{t('common.confirm')}</Txt>
      </Dialog>
    </Page>
  )
}
