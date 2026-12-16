import { router, useLocalSearchParams } from 'expo-router'
import { Download, FileText, MessageCircle, Plus, Wallet } from 'lucide-react-native'
import type { ReactNode } from 'react'
import { useMemo, useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import {
  amountInWords,
  casablancaDateKey,
  centimes,
  computeDocument,
  formatCasablancaDateTime,
  invoiceRemaining,
  isValidIce,
  normalizeMoroccanPhone,
  parseAmountToCentimes,
  sumCentimes,
  toCsv,
} from '@managie/domain'
import { formatDate, formatMoney, formatQuantity } from '@managie/i18n'
import {
  Button,
  Card,
  ChoiceGroup,
  DataTable,
  KpiCard,
  PageHeader,
  Screen,
  Sheet,
  StatusBadge,
  TextField,
  type Column,
} from '@managie/ui'
import type { CustomerFixture } from '@managie/fixtures'
import { downloadTextFile, openWhatsApp } from '../lib/export'
import { paymentMethodKeys } from '../lib/format'
import { goBack } from '../lib/navigation'
import { useThemeColors } from '../lib/theme'
import { useLocale } from '../state/locale'
import {
  customerBalance,
  customerInvoices,
  effectiveTaxBasisPoints,
  invoiceStatus,
  useWorkspace,
  type AppInvoice,
  type AppSale,
} from '../state/workspace'

function statusTone(
  status: ReturnType<typeof invoiceStatus>,
): 'success' | 'warning' | 'danger' | 'info' {
  return status === 'paid'
    ? 'success'
    : status === 'late'
      ? 'danger'
      : status === 'partial'
        ? 'info'
        : 'warning'
}

function statusLabelKey(
  status: ReturnType<typeof invoiceStatus>,
): 'status.paid' | 'status.late' | 'status.partial' | 'status.pending' {
  return status === 'paid'
    ? 'status.paid'
    : status === 'late'
      ? 'status.late'
      : status === 'partial'
        ? 'status.partial'
        : 'status.pending'
}

function customerName(
  customerId: string,
  customers: readonly CustomerFixture[],
  fallback: string,
): string {
  return customers.find((customer) => customer.id === customerId)?.name ?? fallback
}

export function SalesScreen(): ReactNode {
  const { t, locale } = useLocale()
  const params = useLocalSearchParams<{ q?: string }>()
  const { data } = useWorkspace()
  const [search, setSearch] = useState(typeof params.q === 'string' ? params.q : '')
  const [selected, setSelected] = useState<AppSale | undefined>(undefined)
  const rows = useMemo(() => {
    const term = search.trim().toLocaleLowerCase()
    return [...data.sales]
      .sort((a, b) => (a.at < b.at ? 1 : -1))
      .filter((sale) => {
        if (term.length === 0) return true
        const name = customerName(
          sale.customerId,
          data.customers,
          t('pos.walkIn'),
        ).toLocaleLowerCase()
        return sale.ref.toLocaleLowerCase().includes(term) || name.includes(term)
      })
  }, [data.customers, data.sales, search, t])

  const totalRevenue = sumCentimes(rows.map((sale) => sale.total))
  const columns: Column<AppSale>[] = [
    {
      key: 'ref',
      title: t('sales.ref'),
      flex: 0.8,
      nowrap: true,
      render: (row) => (
        <Text className="text-sm font-semibold text-ink dark:text-textOnDark">{row.ref}</Text>
      ),
    },
    {
      key: 'date',
      title: t('sales.date'),
      flex: 1.2,
      nowrap: true,
      render: (row) => formatDate(locale, row.at),
    },
    {
      key: 'customer',
      title: t('sales.customer'),
      flex: 1.5,
      render: (row) => customerName(row.customerId, data.customers, t('pos.walkIn')),
    },
    {
      key: 'items',
      title: t('sales.items'),
      flex: 0.8,
      nowrap: true,
      render: (row) => String(row.lines.length),
    },
    {
      key: 'payment',
      title: t('sales.paymentMethod'),
      flex: 1.2,
      render: (row) => t(paymentMethodKeys[row.paymentMethod]),
    },
    {
      key: 'total',
      title: t('sales.total'),
      flex: 1,
      nowrap: true,
      render: (row) => formatMoney(locale, row.total),
    },
    {
      key: 'status',
      title: t('sales.status'),
      flex: 1,
      render: (row) => (
        <StatusBadge
          label={t(row.paid >= row.total ? 'status.paid' : 'status.pending')}
          tone={row.paid >= row.total ? 'success' : 'warning'}
        />
      ),
    },
    {
      key: 'actions',
      title: t('common.actions'),
      flex: 0.9,
      render: (row) => (
        <Pressable
          accessibilityRole="button"
          onPress={() => setSelected(row)}
          className="min-h-10 justify-center rounded-control bg-blue-50 px-3 dark:bg-surfaceDark-2"
        >
          <Text className="text-xs font-semibold text-blue-700 dark:text-linkOnDark">
            {t('sales.receipt')}
          </Text>
        </Pressable>
      ),
    },
  ]

  const selectedProductName = (productId: string): string =>
    data.products.find((product) => product.id === productId)?.nameFr ?? productId

  return (
    <Screen>
      <PageHeader
        title={t('sales.title')}
        overline={t('sales.overline')}
        action={
          <View className="flex-row flex-wrap gap-2">
            <Button
              label={t('reports.exportCsv')}
              variant="secondary"
              icon={<Download size={16} color="#0E1330" />}
              onPress={() => {
                const csvRows: string[][] = [
                  ['ref', 'date', 'client', 'mode', 'total', 'paye', 'reste'],
                  ...rows.map((sale) => [
                    sale.ref,
                    sale.at,
                    customerName(sale.customerId, data.customers, t('pos.walkIn')),
                    sale.paymentMethod,
                    String(Number(sale.total) / 100),
                    String(Number(sale.paid) / 100),
                    String((Number(sale.total) - Number(sale.paid)) / 100),
                  ]),
                ]
                void downloadTextFile(
                  'ventes-managie.csv',
                  toCsv(csvRows),
                  'text/csv;charset=utf-8',
                )
              }}
            />
            <Button
              label={t('sales.newSale')}
              icon={<Plus size={16} color="#FFFFFF" />}
              onPress={() => router.push('/pos')}
            />
          </View>
        }
      />
      <View className="flex-row flex-wrap gap-3">
        <KpiCard
          label={t('reports.salesCount')}
          value={String(rows.length)}
          icon={<FileText size={18} color="#3A3FE4" />}
        />
        <KpiCard
          label={t('reports.revenue')}
          value={formatMoney(locale, totalRevenue)}
          icon={<Wallet size={18} color="#3A3FE4" />}
        />
      </View>
      <TextField
        label={t('sales.search')}
        value={search}
        onChangeText={setSearch}
        placeholder={t('sales.search')}
      />
      <DataTable
        columns={columns}
        rows={rows}
        keyOf={(row) => row.id}
        emptyTitle={t('sales.empty')}
        emptyMessage={t('sales.emptyHint')}
      />
      <Sheet
        visible={selected !== undefined}
        title={t('sales.receipt')}
        onClose={() => setSelected(undefined)}
      >
        {selected === undefined ? null : (
          <>
            <View className="flex-row items-center justify-between">
              <Text className="text-lg font-bold text-ink dark:text-textOnDark">
                {selected.ref}
              </Text>
              <StatusBadge
                label={t(selected.paid >= selected.total ? 'status.paid' : 'status.pending')}
                tone={selected.paid >= selected.total ? 'success' : 'warning'}
              />
            </View>
            <Text className="text-xs text-text2 dark:text-textOnDark2">
              {formatCasablancaDateTime(selected.at)} ·{' '}
              {customerName(selected.customerId, data.customers, t('pos.walkIn'))}
            </Text>
            <View className="gap-2 rounded-control bg-mist p-3 dark:bg-surfaceDark-2">
              {selected.lines.map((line, index) => {
                const product = data.products.find((item) => item.id === line.productId)
                return (
                  <View
                    key={`${line.productId}-${index}`}
                    className="flex-row items-center justify-between gap-2"
                  >
                    <View className="min-w-0 flex-1">
                      <Text className="text-sm text-ink dark:text-textOnDark">
                        {selectedProductName(line.productId)}
                      </Text>
                      <Text className="text-xs text-text2 dark:text-textOnDark2">
                        {formatQuantity(locale, line.quantityMilli, product?.unit ?? 'piece')} ×{' '}
                        {formatMoney(locale, line.unitPrice)}
                      </Text>
                    </View>
                    <Text className="text-sm font-semibold text-ink dark:text-textOnDark">
                      {formatMoney(
                        locale,
                        centimes(Math.round((Number(line.unitPrice) * line.quantityMilli) / 1000)),
                      )}
                    </Text>
                  </View>
                )
              })}
            </View>
            <View className="flex-row justify-between">
              <Text className="text-sm text-text2 dark:text-textOnDark2">
                {t('pos.paymentMethod')}
              </Text>
              <Text className="text-sm font-semibold text-ink dark:text-textOnDark">
                {t(paymentMethodKeys[selected.paymentMethod])}
              </Text>
            </View>
            <View className="flex-row justify-between">
              <Text className="text-base font-bold text-ink dark:text-textOnDark">
                {t('sales.total')}
              </Text>
              <Text className="text-base font-bold text-ink dark:text-textOnDark">
                {formatMoney(locale, selected.total)}
              </Text>
            </View>
            {selected.paid < selected.total ? (
              <View className="flex-row justify-between">
                <Text className="text-sm text-text2 dark:text-textOnDark2">
                  {t('sales.remaining')}
                </Text>
                <Text className="text-sm font-semibold text-amberText dark:text-amber-200">
                  {formatMoney(locale, centimes(Number(selected.total) - Number(selected.paid)))}
                </Text>
              </View>
            ) : null}
            <Button
              label={t('pos.shareWhatsApp')}
              variant="secondary"
              onPress={() => {
                const customer = data.customers.find((item) => item.id === selected.customerId)
                const message = [
                  data.business.name,
                  `${t('pos.receipt')} ${selected.ref}`,
                  ...selected.lines.map(
                    (line) =>
                      `${selectedProductName(line.productId)} × ${line.quantityMilli / 1000}`,
                  ),
                  `${t('sales.total')}: ${formatMoney(locale, selected.total)}`,
                ].join('\n')
                openWhatsApp(customer?.phone, message)
              }}
              fullWidth
            />
          </>
        )}
      </Sheet>
    </Screen>
  )
}

function CustomerFormSheet({
  visible,
  onClose,
}: {
  readonly visible: boolean
  readonly onClose: () => void
}): ReactNode {
  const { t } = useLocale()
  const { addCustomer } = useWorkspace()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [city, setCity] = useState('')
  const [ice, setIce] = useState('')
  const [creditLimit, setCreditLimit] = useState('')
  const [error, setError] = useState<string | undefined>(undefined)
  return (
    <Sheet visible={visible} title={t('customers.new')} onClose={onClose}>
      <TextField label={t('customers.name')} value={name} onChangeText={setName} />
      <TextField
        label={t('customers.phone')}
        value={phone}
        onChangeText={setPhone}
        keyboardType="phone-pad"
        placeholder="+212 6 12 34 56 78"
      />
      <TextField label={t('customers.city')} value={city} onChangeText={setCity} />
      <TextField
        label={t('customers.ice')}
        value={ice}
        onChangeText={setIce}
        keyboardType="numeric"
        hint="15 chiffres pour les clients professionnels."
      />
      <TextField
        label={`${t('customers.creditLimit')} (DH)`}
        value={creditLimit}
        onChangeText={setCreditLimit}
        keyboardType="decimal-pad"
        placeholder="0,00"
      />
      {error === undefined ? null : (
        <Text className="text-sm text-red-700 dark:text-red-300">{error}</Text>
      )}
      <Button
        label={t('common.save')}
        onPress={() => {
          if (name.trim().length === 0) {
            setError(t('common.required'))
            return
          }
          const normalizedPhone = normalizeMoroccanPhone(phone)
          if (!normalizedPhone.ok) {
            setError(t('customers.phone'))
            return
          }
          if (ice.trim().length > 0 && !isValidIce(ice)) {
            setError(`${t('customers.ice')}: ${t('common.invalidValue')}`)
            return
          }
          const limit = parseAmountToCentimes(creditLimit.trim().length === 0 ? '0' : creditLimit)
          if (!limit.ok) {
            setError(t('common.invalidValue'))
            return
          }
          addCustomer({
            name: name.trim(),
            city: city.trim(),
            phone: normalizedPhone.value,
            creditLimit: limit.value,
            ...(ice.trim().length === 0 ? {} : { ice: ice.trim() }),
          })
          setName('')
          setPhone('')
          setCity('')
          setIce('')
          setCreditLimit('')
          setError(undefined)
          onClose()
        }}
        fullWidth
      />
    </Sheet>
  )
}

export function CustomersScreen(): ReactNode {
  const { t, locale } = useLocale()
  const colors = useThemeColors()
  const params = useLocalSearchParams<{ q?: string; collect?: string }>()
  const { data, recordPayment } = useWorkspace()
  const [search, setSearch] = useState(typeof params.q === 'string' ? params.q : '')
  const [formOpen, setFormOpen] = useState(false)
  const [selectedId, setSelectedId] = useState<string | undefined>(() => {
    if (params.collect !== '1') return undefined
    return data.customers.find((customer) => customerBalance(data, customer.id) > 0)?.id
  })
  const [paymentAmount, setPaymentAmount] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<
    'cash' | 'card' | 'cheque' | 'transfer' | 'mobile_wallet'
  >('cash')
  const [error, setError] = useState<string | undefined>(undefined)
  const [notice, setNotice] = useState<string | undefined>(undefined)
  const todayKey = casablancaDateKey(new Date().toISOString())
  const selectedCustomer = data.customers.find((customer) => customer.id === selectedId)
  const selectedBalance =
    selectedCustomer === undefined ? centimes(0) : customerBalance(data, selectedCustomer.id)
  const rows = useMemo(() => {
    const term = search.trim().toLocaleLowerCase()
    return data.customers.filter(
      (customer) =>
        term.length === 0 ||
        customer.name.toLocaleLowerCase().includes(term) ||
        customer.phone.includes(term) ||
        customer.city.toLocaleLowerCase().includes(term),
    )
  }, [data.customers, search])
  const totalOwed = sumCentimes(
    data.customers.map((customer) => customerBalance(data, customer.id)),
  )
  const columns: Column<CustomerFixture>[] = [
    {
      key: 'name',
      title: t('customers.name'),
      flex: 1.8,
      render: (row) => (
        <View>
          <Text className="text-sm font-semibold text-ink dark:text-textOnDark">{row.name}</Text>
          <Text className="text-xs text-textMuted dark:text-textOnDark2">
            {row.city} · {row.phone}
          </Text>
        </View>
      ),
    },
    {
      key: 'balance',
      title: t('customers.balance'),
      flex: 1,
      nowrap: true,
      render: (row) => formatMoney(locale, customerBalance(data, row.id)),
    },
    {
      key: 'limit',
      title: t('customers.creditLimit'),
      flex: 1,
      nowrap: true,
      render: (row) => formatMoney(locale, row.creditLimit),
    },
    {
      key: 'status',
      title: t('table.status'),
      flex: 1.3,
      render: (row) => {
        const balance = customerBalance(data, row.id)
        const overdue = customerInvoices(data, row.id).some(
          (invoice) => invoiceRemaining(invoice) > 0 && invoiceStatus(invoice, todayKey) === 'late',
        )
        if (balance > row.creditLimit) {
          return <StatusBadge label={t('customers.creditExceeded')} tone="danger" />
        }
        if (overdue) return <StatusBadge label={t('customers.overdue')} tone="warning" />
        if (balance > 0) return <StatusBadge label={t('status.pending')} tone="info" />
        return <StatusBadge label={t('status.paid')} tone="success" />
      },
    },
    {
      key: 'actions',
      title: t('common.actions'),
      flex: 1.4,
      render: (row) => {
        const balance = customerBalance(data, row.id)
        return (
          <View className="flex-row gap-1.5">
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setSelectedId(row.id)
                setPaymentAmount(
                  balance > 0 ? (Number(balance) / 100).toFixed(2).replace('.', ',') : '',
                )
                setError(undefined)
                setNotice(undefined)
              }}
              className="min-h-10 justify-center rounded-control bg-blue-50 px-2.5 dark:bg-surfaceDark-2"
            >
              <Text className="text-xs font-semibold text-blue-700 dark:text-linkOnDark">
                {t('customers.collectPayment')}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('pos.shareWhatsApp')}
              onPress={() => {
                const invoices = customerInvoices(data, row.id)
                const lines = invoices.map(
                  (invoice) =>
                    `${invoice.number} · ${formatMoney(locale, invoice.total)} · ${t('invoices.paid')} ${formatMoney(locale, invoice.paid)}`,
                )
                const message = [
                  `${data.business.name} — ${t('customers.title')} ${row.name}`,
                  ...lines,
                  `${t('customers.balance')}: ${formatMoney(locale, balance)}`,
                ].join('\n')
                openWhatsApp(row.phone, message)
              }}
              className="min-h-10 w-10 items-center justify-center rounded-control bg-mist dark:bg-surfaceDark-2"
            >
              <MessageCircle size={16} color={colors.brand} />
            </Pressable>
          </View>
        )
      },
    },
  ]
  const paymentMethods: readonly ('cash' | 'card' | 'cheque' | 'transfer' | 'mobile_wallet')[] = [
    'cash',
    'card',
    'cheque',
    'transfer',
    'mobile_wallet',
  ]
  return (
    <Screen>
      <PageHeader
        title={t('customers.title')}
        overline={t('customers.overline')}
        onBack={goBack}
        action={
          <Button
            label={t('customers.new')}
            icon={<Plus size={16} color="#FFFFFF" />}
            onPress={() => setFormOpen(true)}
          />
        }
      />
      {notice === undefined ? null : (
        <Text className="rounded-control bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
          {notice}
        </Text>
      )}
      <View className="flex-row flex-wrap gap-3">
        <KpiCard
          label={t('customers.title')}
          value={String(rows.length)}
          icon={<Wallet size={18} color="#3A3FE4" />}
        />
        <KpiCard
          label={t('home.creditOwed')}
          value={formatMoney(locale, totalOwed)}
          tone={Number(totalOwed) > 0 ? 'warning' : 'positive'}
        />
      </View>
      <TextField
        label={t('customers.search')}
        value={search}
        onChangeText={setSearch}
        placeholder={t('customers.search')}
      />
      <DataTable
        columns={columns}
        rows={rows}
        keyOf={(row) => row.id}
        emptyTitle={t('customers.empty')}
        emptyMessage={t('customers.emptyHint')}
        emptyActionLabel={t('customers.new')}
        onEmptyAction={() => setFormOpen(true)}
      />
      <CustomerFormSheet visible={formOpen} onClose={() => setFormOpen(false)} />
      <Sheet
        visible={selectedCustomer !== undefined}
        title={t('customers.collectPayment')}
        onClose={() => setSelectedId(undefined)}
      >
        {selectedCustomer === undefined ? null : (
          <>
            <Text className="text-base font-bold text-ink dark:text-textOnDark">
              {selectedCustomer.name}
            </Text>
            <Text className="text-sm text-text2 dark:text-textOnDark2">
              {t('customers.balance')}: {formatMoney(locale, selectedBalance)}
            </Text>
            <TextField
              label={t('customers.amount')}
              value={paymentAmount}
              onChangeText={setPaymentAmount}
              keyboardType="decimal-pad"
            />
            <ChoiceGroup
              label={t('pos.paymentMethod')}
              value={paymentMethod}
              options={paymentMethods}
              onChange={setPaymentMethod}
              labelFor={(method) => t(paymentMethodKeys[method])}
            />
            <Text className="text-xs text-text2 dark:text-textOnDark2">
              {t('customers.allocate')}
            </Text>
            {error === undefined ? null : (
              <Text className="text-sm text-red-700 dark:text-red-300">{error}</Text>
            )}
            <Button
              label={t('pos.completeSale')}
              onPress={() => {
                const parsed = parseAmountToCentimes(paymentAmount)
                if (!parsed.ok || parsed.value <= 0) {
                  setError(t('common.invalidValue'))
                  return
                }
                if (parsed.value > selectedBalance) {
                  setError(t('common.invalidValue'))
                  return
                }
                if (!recordPayment(selectedCustomer.id, parsed.value, paymentMethod)) {
                  setError(t('common.invalidValue'))
                  return
                }
                setSelectedId(undefined)
                setPaymentAmount('')
                setError(undefined)
                setNotice(t('customers.paymentDone'))
              }}
              fullWidth
            />
          </>
        )}
      </Sheet>
    </Screen>
  )
}

export function InvoicesScreen(): ReactNode {
  const { t, locale } = useLocale()
  const params = useLocalSearchParams<{ q?: string }>()
  const { data } = useWorkspace()
  const [search, setSearch] = useState(typeof params.q === 'string' ? params.q : '')
  const [selected, setSelected] = useState<AppInvoice | undefined>(undefined)
  const todayKey = casablancaDateKey(new Date().toISOString())
  const rows = useMemo(() => {
    const term = search.trim().toLocaleLowerCase()
    return [...data.invoices]
      .sort((a, b) => (a.issuedAt < b.issuedAt ? 1 : -1))
      .filter((invoice) => {
        if (term.length === 0) return true
        const name = customerName(
          invoice.customerId,
          data.customers,
          t('pos.walkIn'),
        ).toLocaleLowerCase()
        return invoice.number.toLocaleLowerCase().includes(term) || name.includes(term)
      })
  }, [data.customers, data.invoices, search, t])
  const remainingTotal = sumCentimes(
    rows.map((invoice) => centimes(Math.max(0, Number(invoiceRemaining(invoice))))),
  )
  const columns: Column<AppInvoice>[] = [
    {
      key: 'number',
      title: t('invoices.number'),
      flex: 1.2,
      nowrap: true,
      render: (row) => (
        <Text className="text-sm font-semibold text-ink dark:text-textOnDark">{row.number}</Text>
      ),
    },
    {
      key: 'customer',
      title: t('sales.customer'),
      flex: 1.6,
      render: (row) => customerName(row.customerId, data.customers, t('pos.walkIn')),
    },
    {
      key: 'issued',
      title: t('invoices.issuedAt'),
      flex: 1.1,
      nowrap: true,
      render: (row) => formatDate(locale, row.issuedAt),
    },
    {
      key: 'due',
      title: t('invoices.dueDate'),
      flex: 1.1,
      nowrap: true,
      render: (row) => row.dueDate.split('-').reverse().join('/'),
    },
    {
      key: 'total',
      title: t('invoices.total'),
      flex: 1,
      nowrap: true,
      render: (row) => formatMoney(locale, row.total),
    },
    {
      key: 'remaining',
      title: t('sales.remaining'),
      flex: 1,
      nowrap: true,
      render: (row) => formatMoney(locale, centimes(Math.max(0, Number(invoiceRemaining(row))))),
    },
    {
      key: 'status',
      title: t('invoices.status'),
      flex: 1.2,
      render: (row) => {
        const status = invoiceStatus(row, todayKey)
        return <StatusBadge label={t(statusLabelKey(status))} tone={statusTone(status)} />
      },
    },
    {
      key: 'actions',
      title: t('common.actions'),
      flex: 0.8,
      render: (row) => (
        <Pressable
          accessibilityRole="button"
          onPress={() => setSelected(row)}
          className="min-h-10 justify-center rounded-control bg-blue-50 px-3 dark:bg-surfaceDark-2"
        >
          <Text className="text-xs font-semibold text-blue-700 dark:text-linkOnDark">
            {t('invoices.view')}
          </Text>
        </Pressable>
      ),
    },
  ]
  const selectedCustomer =
    selected === undefined
      ? undefined
      : data.customers.find((customer) => customer.id === selected.customerId)
  const identityRows: readonly { readonly label: string; readonly value: string }[] =
    selected === undefined
      ? []
      : [
          { label: t('invoices.seller'), value: data.business.identity.name },
          { label: t('settings.legalForm'), value: data.business.identity.legalForm },
          { label: t('settings.capital'), value: data.business.identity.capital },
          { label: t('settings.address'), value: data.business.identity.address },
          { label: t('settings.city'), value: data.business.identity.city },
          { label: t('invoices.ice'), value: data.business.identity.ice },
          { label: t('settings.ifNumber'), value: data.business.identity.ifNumber },
          { label: t('settings.rc'), value: data.business.identity.rc },
          { label: t('settings.rcTribunal'), value: data.business.identity.rcTribunal },
          { label: t('settings.patente'), value: data.business.identity.patente },
          { label: t('settings.cnss'), value: data.business.identity.cnss },
          { label: t('settings.rib'), value: data.business.identity.rib },
          { label: t('settings.phone'), value: data.business.identity.phone },
          { label: t('settings.email'), value: data.business.identity.email },
        ].filter((row) => row.value.trim().length > 0)
  return (
    <Screen>
      <PageHeader
        title={t('invoices.title')}
        overline={t('invoices.overline')}
        onBack={goBack}
        action={
          <Button
            label={t('reports.exportCsv')}
            variant="secondary"
            icon={<Download size={16} color="#0E1330" />}
            onPress={() => {
              const csvRows: string[][] = [
                ['numero', 'client', 'emise', 'echeance', 'total', 'paye', 'reste', 'statut'],
                ...rows.map((invoice) => [
                  invoice.number,
                  customerName(invoice.customerId, data.customers, t('pos.walkIn')),
                  invoice.issuedAt,
                  invoice.dueDate,
                  String(Number(invoice.total) / 100),
                  String(Number(invoice.paid) / 100),
                  String(Math.max(0, Number(invoiceRemaining(invoice))) / 100),
                  invoiceStatus(invoice, todayKey),
                ]),
              ]
              void downloadTextFile(
                'factures-managie.csv',
                toCsv(csvRows),
                'text/csv;charset=utf-8',
              )
            }}
          />
        }
      />
      <View className="flex-row flex-wrap gap-3">
        <KpiCard
          label={t('invoices.title')}
          value={String(rows.length)}
          icon={<FileText size={18} color="#3A3FE4" />}
        />
        <KpiCard
          label={t('sales.remaining')}
          value={formatMoney(locale, remainingTotal)}
          tone={Number(remainingTotal) > 0 ? 'warning' : 'positive'}
        />
      </View>
      <TextField
        label={t('invoices.search')}
        value={search}
        onChangeText={setSearch}
        placeholder={t('invoices.search')}
      />
      <DataTable
        columns={columns}
        rows={rows}
        keyOf={(row) => row.id}
        emptyTitle={t('invoices.empty')}
        emptyMessage={t('invoices.emptyHint')}
      />
      <Sheet
        visible={selected !== undefined}
        title={t('invoices.detailTitle')}
        onClose={() => setSelected(undefined)}
      >
        {selected === undefined ? null : (
          <>
            <View className="flex-row items-center justify-between gap-2">
              <Text className="text-lg font-bold text-ink dark:text-textOnDark">
                {selected.number}
              </Text>
              <StatusBadge
                label={t(statusLabelKey(invoiceStatus(selected, todayKey)))}
                tone={statusTone(invoiceStatus(selected, todayKey))}
              />
            </View>
            <Text className="text-xs text-text2 dark:text-textOnDark2">
              {t('invoices.documentDraftNotice')}
            </Text>
            <Card className="p-3">
              <Text className="mb-2 text-xs font-bold uppercase tracking-wide text-textMuted dark:text-textOnDark2">
                {t('invoices.legalMentions')}
              </Text>
              {identityRows.map((row) => (
                <View key={row.label} className="flex-row justify-between gap-3 py-0.5">
                  <Text className="text-xs text-textMuted dark:text-textOnDark2">{row.label}</Text>
                  <Text className="flex-1 text-right text-xs text-ink dark:text-textOnDark">
                    {row.value}
                  </Text>
                </View>
              ))}
              {selectedCustomer === undefined ? null : (
                <View className="mt-2 border-t border-line pt-2 dark:border-lineDark">
                  <Text className="text-xs font-bold text-ink dark:text-textOnDark">
                    {t('invoices.buyer')}: {selectedCustomer.name}
                  </Text>
                  <Text className="text-xs text-text2 dark:text-textOnDark2">
                    {selectedCustomer.city} · {selectedCustomer.phone}
                    {selectedCustomer.ice === undefined
                      ? ''
                      : ` · ${t('invoices.ice')} ${selectedCustomer.ice}`}
                  </Text>
                </View>
              )}
            </Card>
            {selected.lines === undefined || selected.lines.length === 0 ? null : (
              <View className="gap-1">
                {selected.lines.map((line, index) => {
                  const product = data.products.find((item) => item.id === line.productId)
                  return (
                    <View
                      key={`${line.productId}-${index}`}
                      className="flex-row justify-between gap-2"
                    >
                      <Text className="flex-1 text-sm text-ink dark:text-textOnDark">
                        {product?.nameFr ?? line.productId} ×{' '}
                        {formatQuantity(locale, line.quantityMilli, product?.unit ?? 'piece')}
                      </Text>
                      <Text className="text-sm text-ink dark:text-textOnDark">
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
            )}
            {selected.lines === undefined || selected.lines.length === 0 ? (
              <View className="flex-row justify-between">
                <Text className="text-base font-bold text-ink dark:text-textOnDark">
                  {t('invoices.gross')}
                </Text>
                <Text className="text-base font-bold text-ink dark:text-textOnDark">
                  {formatMoney(locale, selected.total)}
                </Text>
              </View>
            ) : (
              (() => {
                const computed = computeDocument(
                  selected.lines.map((line, index) => ({
                    id: `${selected.id}-${index}`,
                    unitPrice: line.unitPrice,
                    quantityMilli: line.quantityMilli,
                    taxRateBasisPoints: effectiveTaxBasisPoints(data, line.taxRateId),
                    taxMode: line.taxMode,
                  })),
                )
                return (
                  <View className="gap-1 rounded-control bg-mist p-3 dark:bg-surfaceDark-2">
                    <View className="flex-row justify-between">
                      <Text className="text-sm text-text2 dark:text-textOnDark2">
                        {t('invoices.net')}
                      </Text>
                      <Text className="text-sm text-ink dark:text-textOnDark">
                        {formatMoney(locale, computed.totalNet)}
                      </Text>
                    </View>
                    <View className="flex-row justify-between">
                      <Text className="text-sm text-text2 dark:text-textOnDark2">
                        {t('invoices.tax')}
                      </Text>
                      <Text className="text-sm text-ink dark:text-textOnDark">
                        {formatMoney(locale, computed.totalTax)}
                      </Text>
                    </View>
                    <View className="flex-row justify-between">
                      <Text className="text-sm font-bold text-ink dark:text-textOnDark">
                        {t('invoices.gross')}
                      </Text>
                      <Text className="text-sm font-bold text-ink dark:text-textOnDark">
                        {formatMoney(locale, selected.total)}
                      </Text>
                    </View>
                  </View>
                )
              })()
            )}
            <View className="flex-row justify-between">
              <Text className="text-sm text-text2 dark:text-textOnDark2">{t('invoices.paid')}</Text>
              <Text className="text-sm font-semibold text-ink dark:text-textOnDark">
                {formatMoney(locale, selected.paid)}
              </Text>
            </View>
            <View className="flex-row justify-between">
              <Text className="text-sm text-text2 dark:text-textOnDark2">
                {t('sales.remaining')}
              </Text>
              <Text className="text-sm font-semibold text-ink dark:text-textOnDark">
                {formatMoney(locale, centimes(Math.max(0, Number(invoiceRemaining(selected)))))}
              </Text>
            </View>
            <View>
              <Text className="text-xs font-bold uppercase tracking-wide text-textMuted dark:text-textOnDark2">
                {t('invoices.amountInWords')}
              </Text>
              <Text className="mt-1 text-sm text-ink dark:text-textOnDark">
                {amountInWords(locale === 'ar' ? 'ar' : 'fr', selected.total)}
              </Text>
            </View>
            <Button
              label={t('invoices.share')}
              variant="secondary"
              onPress={() => {
                const message = [
                  `${data.business.identity.name} — ${selected.number}`,
                  `${t('invoices.gross')}: ${formatMoney(locale, selected.total)}`,
                  `${t('invoices.amountInWords')}: ${amountInWords(locale === 'ar' ? 'ar' : 'fr', selected.total)}`,
                  selected.dueDate === ''
                    ? ''
                    : `${t('invoices.dueDate')}: ${selected.dueDate.split('-').reverse().join('/')}`,
                  data.business.identity.ice.length === 0
                    ? ''
                    : `${t('invoices.ice')}: ${data.business.identity.ice}`,
                ]
                  .filter((line) => line.length > 0)
                  .join('\n')
                openWhatsApp(selectedCustomer?.phone, message)
              }}
              fullWidth
            />
          </>
        )}
      </Sheet>
    </Screen>
  )
}
