import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { Building2, Globe, Palette, Percent, Printer, ShieldCheck, Trash2, Users } from 'lucide-react-native'
import { Switch, View } from 'react-native'
import { unwrap, type Schemas } from '@managie/api-client'
import {
  Badge,
  Button,
  Card,
  Chips,
  Dialog,
  InlineAlert,
  KeyValueRow,
  LoadingState,
  Page,
  SelectField,
  TextField,
  Txt,
  useToast,
} from '@/components/ui'
import { api } from '@/lib/api'
import { errorMessage, roleLabel, todayIsoDate } from '@/lib/format'
import { getPrinterTarget, setPrinterTarget } from '@/lib/offline'
import { supportedLocales, useI18n } from '@/state/i18n'
import { useSession } from '@/state/session'
import { useAppTheme, type ThemeMode } from '@/state/theme'

type Business = Schemas['Business']
type BusinessInput = Schemas['BusinessInput']
type TaxRateRow = Schemas['TaxRateRow']

const TYPES = ['epicerie', 'superette', 'boutique', 'quincaillerie', 'grossiste', 'distributeur'] as const
const TYPE_LABELS: Record<string, string> = {
  epicerie: 'onboarding.grocery',
  superette: 'onboarding.superette',
  boutique: 'onboarding.boutique',
  quincaillerie: 'onboarding.hardware',
  grossiste: 'onboarding.wholesaler',
  distributeur: 'onboarding.distributor',
}
const LOCALE_NAMES: Record<string, string> = { fr: 'Français', ar: 'العربية', en: 'English' }

interface BusinessForm {
  name: string
  business_type: string
  phone: string
  email: string
  city: string
  address: string
  ice: string
  if_number: string
  rc: string
  invoice_prefix: string
  subject_to_tva: boolean
  default_tax_mode: string
  allow_negative_stock: boolean
}

function toForm(business: Business): BusinessForm {
  return {
    name: business.name,
    business_type: business.business_type,
    phone: business.phone ?? '',
    email: business.email ?? '',
    city: business.city ?? '',
    address: business.address ?? '',
    ice: business.ice ?? '',
    if_number: business.if_number ?? '',
    rc: business.rc ?? '',
    invoice_prefix: business.invoice_prefix,
    subject_to_tva: business.subject_to_tva,
    default_tax_mode: business.default_tax_mode,
    allow_negative_stock: business.allow_negative_stock,
  }
}

export default function SettingsScreen() {
  const { t, locale, setLocale, dir } = useI18n()
  const { business, businesses, selectBusiness, role, setBusiness, reload, user, logout } = useSession()
  const { mode, setMode, colors, spacing } = useAppTheme()
  const toast = useToast()
  const router = useRouter()
  const queryClient = useQueryClient()

  const [form, setForm] = useState<BusinessForm | null>(business ? toForm(business) : null)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [busy, setBusy] = useState(false)

  const [printer, setPrinter] = useState('')
  const [rates, setRates] = useState(false)
  const [membersOpen, setMembersOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deletePassword, setDeletePassword] = useState('')
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)

  const [rateId, setRateId] = useState('')
  const [rateLabel, setRateLabel] = useState('')
  const [rateValue, setRateValue] = useState('')
  const [rateFrom, setRateFrom] = useState(todayIsoDate())
  const [rateError, setRateError] = useState<string | null>(null)

  useEffect(() => {
    if (business) setForm(toForm(business))
  }, [business])

  useEffect(() => {
    void getPrinterTarget().then(setPrinter).catch(() => undefined)
  }, [])

  const ratesQuery = useQuery({
    queryKey: ['tax-rates'],
    queryFn: async () => unwrap(await api.GET('/v1/tax-rates')),
  })
  const membersQuery = useQuery({
    queryKey: ['members'],
    enabled: membersOpen,
    queryFn: async () => unwrap(await api.GET('/v1/members')),
  })
  const sortedRates = useMemo<TaxRateRow[]>(
    () => (ratesQuery.data ?? []).slice().sort((a, b) => b.effective_from.localeCompare(a.effective_from) || b.rate_bp - a.rate_bp),
    [ratesQuery.data],
  )

  const canManage = role === 'owner' || role === 'manager'
  const update = (patch: Partial<BusinessForm>) => setForm((current) => (current ? { ...current, ...patch } : current))

  const saveBusiness = async () => {
    if (!form) return
    setFormError(null)
    if (!form.name.trim()) {
      setFormError(t('products.requiredField'))
      return
    }
    if (form.ice.trim() && !/^\d{15}$/.test(form.ice.trim())) {
      setFormError(`${t('settings.ice')} (15)`)
      return
    }
    setSaving(true)
    try {
      const body: BusinessInput = {
        name: form.name.trim(),
        business_type: form.business_type,
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
        city: form.city.trim() || null,
        address: form.address.trim() || null,
        ice: form.ice.trim() || null,
        if_number: form.if_number.trim() || null,
        rc: form.rc.trim() || null,
        invoice_prefix: form.invoice_prefix.trim() || 'FA',
        subject_to_tva: form.subject_to_tva,
        default_tax_mode: form.default_tax_mode,
        allow_negative_stock: form.allow_negative_stock,
      }
      const updated = unwrap(await api.PATCH('/v1/businesses/current', { body }))
      setBusiness(updated)
      await reload()
      toast.success(t('settings.done'))
      await queryClient.invalidateQueries()
    } catch (err) {
      setFormError(errorMessage(t, err))
    } finally {
      setSaving(false)
    }
  }

  const savePrinter = async () => {
    await setPrinterTarget(printer)
    toast.success(t('settings.done'))
  }

  const addRate = async () => {
    setRateError(null)
    const id = rateId.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '')
    const value = Number(rateValue.replace(',', '.'))
    if (!id || !rateLabel.trim() || Number.isNaN(value) || value < 0 || value > 100) {
      setRateError(t('common.invalidValue'))
      return
    }
    setSaving(true)
    try {
      unwrap(
        await api.POST('/v1/tax-rates', {
          body: { id, label: rateLabel.trim(), rate_bp: Math.round(value * 100), effective_from: rateFrom, effective_to: null, exempt: value === 0 },
        }),
      )
      toast.success(t('settings.rateSaved'))
      setRateId('')
      setRateLabel('')
      setRateValue('')
      await queryClient.invalidateQueries()
    } catch (err) {
      setRateError(errorMessage(t, err))
    } finally {
      setSaving(false)
    }
  }

  const deleteRate = async (rate: TaxRateRow) => {
    setBusy(true)
    try {
      unwrap(await api.DELETE('/v1/tax-rates/{id}', { params: { path: { id: rate.id }, query: { effective_from: rate.effective_from } } }))
      toast.success(t('settings.done'))
      await queryClient.invalidateQueries()
    } catch (err) {
      toast.error(errorMessage(t, err))
    } finally {
      setBusy(false)
    }
  }

  const signOut = async () => {
    setBusy(true)
    try {
      await logout()
      queryClient.clear()
      router.replace('/login')
    } finally {
      setBusy(false)
    }
  }

  const deleteAccount = async () => {
    setDeleteError(null)
    setDeleteBusy(true)
    try {
      await api.DELETE('/v1/account', { body: { password: deletePassword || null } })
      await logout()
      toast.success(t('settings.accountDeleted'))
      setDeleteOpen(false)
      router.replace('/login')
    } catch (err) {
      setDeleteError(errorMessage(t, err))
    } finally {
      setDeleteBusy(false)
    }
  }

  if (!form || !business) {
    return (
      <Page title={t('settings.title')} back>
        <LoadingState label={t('common.loading')} />
      </Page>
    )
  }

  const switchColor = { false: colors.border, true: colors.primary }

  return (
    <Page title={t('settings.title')} subtitle={t('settings.subtitle')} overline={t('nav.settings')} back>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Palette size={17} color={colors.primary} />
          <Txt variant="heading">{t('settings.appearance')}</Txt>
        </View>
        <Txt variant="small">{t('settings.mode')}</Txt>
        <Chips
          options={[
            { value: 'light', label: t('settings.light') },
            { value: 'dark', label: t('settings.dark') },
            { value: 'system', label: t('settings.system') },
          ]}
          value={mode}
          onChange={(value) => setMode(value as ThemeMode)}
          fill
        />
        <Txt variant="tiny">{t('settings.modeHint')}</Txt>
        <Txt variant="small">{t('settings.language')}</Txt>
        <Chips
          options={supportedLocales.map((value) => ({ value, label: LOCALE_NAMES[value] ?? value.toUpperCase() }))}
          value={locale}
          onChange={(value) => setLocale(value as typeof locale)}
          fill
        />
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <Badge label={`${dir.toUpperCase()} · ${locale.toUpperCase()}`} tone="info" icon={<Globe size={11} color={colors.link} />} />
        </View>
      </Card>

      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Printer size={17} color={colors.primary} />
          <Txt variant="heading">{t('settings.printer')}</Txt>
        </View>
        <TextField value={printer} onChangeText={setPrinter} placeholder="tcp://192.168.1.50:9100" autoCapitalize="none" autoCorrect={false} />
        <Button label={t('common.save')} variant="secondary" onPress={() => void savePrinter()} />
      </Card>

      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Building2 size={17} color={colors.primary} />
          <Txt variant="heading">{t('settings.company')}</Txt>
        </View>
        {formError ? <InlineAlert tone="danger">{formError}</InlineAlert> : null}
        {businesses.length > 1 ? (
          <SelectField
            label={t('shell.business')}
            value={business.id}
            options={businesses.map((item) => ({ value: item.business.id, label: item.business.name }))}
            onChange={selectBusiness}
          />
        ) : null}
        <TextField label={t('settings.companyName')} value={form.name} onChangeText={(value) => update({ name: value })} editable={canManage} required />
        <SelectField
          label={t('settings.businessType')}
          value={form.business_type}
          options={TYPES.map((type) => ({ value: type, label: t(TYPE_LABELS[type] as never) }))}
          onChange={(value) => update({ business_type: value })}
          disabled={!canManage}
        />
        <TextField label={t('settings.phone')} value={form.phone} onChangeText={(value) => update({ phone: value })} keyboardType="phone-pad" editable={canManage} />
        <TextField label={t('settings.email')} value={form.email} onChangeText={(value) => update({ email: value })} keyboardType="email-address" autoCapitalize="none" editable={canManage} />
        <TextField label={t('settings.city')} value={form.city} onChangeText={(value) => update({ city: value })} editable={canManage} />
        <TextField label={t('settings.address')} value={form.address} onChangeText={(value) => update({ address: value })} editable={canManage} />
        <TextField label={t('settings.ice')} value={form.ice} onChangeText={(value) => update({ ice: value })} keyboardType="number-pad" maxLength={15} editable={canManage} />
        <TextField label={t('settings.ifNumber')} value={form.if_number} onChangeText={(value) => update({ if_number: value })} editable={canManage} />
        <TextField label={t('settings.rc')} value={form.rc} onChangeText={(value) => update({ rc: value })} editable={canManage} />
        <TextField label={t('settings.invoicePrefix')} value={form.invoice_prefix} onChangeText={(value) => update({ invoice_prefix: value })} editable={canManage} />

        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Txt size={14} weight="600">
              {t('settings.subjectToTva')}
            </Txt>
            <Txt variant="tiny">{t('settings.subjectToTvaHint')}</Txt>
          </View>
          <Switch
            value={form.subject_to_tva}
            disabled={!canManage}
            onValueChange={(value) => update({ subject_to_tva: value })}
            trackColor={switchColor}
            thumbColor={colors.surface}
          />
        </View>
        <SelectField
          label={t('settings.defaultTaxMode')}
          value={form.default_tax_mode}
          options={[
            { value: 'ttc', label: t('settings.taxModeTtc') },
            { value: 'ht', label: t('settings.taxModeHt') },
          ]}
          onChange={(value) => update({ default_tax_mode: value })}
          disabled={!canManage}
        />
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Txt size={14} weight="600">
              {t('settings.allowNegativeStock')}
            </Txt>
            <Txt variant="tiny">{t('settings.allowNegativeStockHint')}</Txt>
          </View>
          <Switch
            value={form.allow_negative_stock}
            disabled={!canManage}
            onValueChange={(value) => update({ allow_negative_stock: value })}
            trackColor={switchColor}
            thumbColor={colors.surface}
          />
        </View>
        {canManage ? (
          <Button label={t('common.save')} loading={saving} onPress={() => void saveBusiness()} fullWidth />
        ) : (
          <InlineAlert tone="info">{t('errors.forbidden')}</InlineAlert>
        )}
      </Card>

      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Percent size={17} color={colors.primary} />
            <Txt variant="heading">{t('settings.taxRates')}</Txt>
          </View>
          <Button label={rates ? t('common.close') : t('common.viewAll')} variant="secondary" size="sm" onPress={() => setRates((value) => !value)} />
        </View>
        {rates ? (
          <>
            {ratesQuery.isLoading ? <LoadingState label={t('common.loading')} /> : null}
            {sortedRates.length === 0 ? <Txt variant="small">{t('settings.noRates')}</Txt> : null}
            {sortedRates.map((rate) => (
              <View key={`${rate.id}-${rate.effective_from}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Txt size={14} weight="700">
                    {rate.label}
                  </Txt>
                  <Txt variant="tiny" mono>
                    {rate.id} · {rate.effective_from}
                  </Txt>
                </View>
                <Txt size={13} weight="700" mono>
                  {rate.rate_bp / 100} %
                </Txt>
                {canManage ? (
                  <Button label={t('common.delete')} variant="ghost" size="sm" onPress={() => void deleteRate(rate)} />
                ) : null}
              </View>
            ))}
            {canManage ? (
              <View style={{ gap: spacing[2], paddingTop: 8 }}>
                <Txt variant="label">{t('settings.ratesAdd')}</Txt>
                {rateError ? <InlineAlert tone="danger">{rateError}</InlineAlert> : null}
                <TextField label="ID" value={rateId} onChangeText={setRateId} placeholder="tva_custom" autoCapitalize="none" />
                <TextField label={t('settings.rateLabel')} value={rateLabel} onChangeText={setRateLabel} placeholder="TVA 20 %" />
                <TextField label={t('settings.rateValue')} value={rateValue} onChangeText={setRateValue} keyboardType="decimal-pad" placeholder="20" />
                <TextField label={t('settings.effectiveFrom')} value={rateFrom} onChangeText={setRateFrom} placeholder="2026-01-01" />
                <Button label={t('settings.ratesAdd')} variant="secondary" loading={saving} onPress={() => void addRate()} fullWidth />
              </View>
            ) : null}
          </>
        ) : null}
      </Card>

      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Users size={17} color={colors.primary} />
            <Txt variant="heading">{t('settings.members')}</Txt>
          </View>
          <Button label={membersOpen ? t('common.close') : t('common.viewAll')} variant="secondary" size="sm" onPress={() => setMembersOpen((value) => !value)} />
        </View>
        {membersOpen ? (
          <>
            <Txt variant="small">{t('settings.inviteHint')}</Txt>
            {membersQuery.isLoading ? <LoadingState label={t('common.loading')} /> : null}
            {(membersQuery.data ?? []).map((member) => (
              <View key={member.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Txt size={14} weight="700" numberOfLines={1}>
                    {member.name}
                    {member.id === user?.id ? ` · ${t('settings.profile')}` : ''}
                  </Txt>
                  <Txt variant="tiny" numberOfLines={1}>
                    {member.email}
                  </Txt>
                </View>
                <Badge label={roleLabel(t, member.role)} tone={member.role === 'owner' ? 'info' : 'neutral'} />
              </View>
            ))}
          </>
        ) : null}
      </Card>

      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <ShieldCheck size={17} color={colors.primary} />
          <Txt variant="heading">{t('settings.profile')}</Txt>
        </View>
        <KeyValueRow label={t('auth.name')} value={user?.name ?? '—'} />
        <KeyValueRow label={t('auth.email')} value={user?.email ?? '—'} />
        <KeyValueRow label={t('settings.role')} value={roleLabel(t, role)} />
        <Button label={t('shell.signOut')} variant="secondary" loading={busy} onPress={() => void signOut()} fullWidth />
        <View style={{ height: 1, backgroundColor: colors.border, marginVertical: 4 }} />
        <Txt variant="label">{t('settings.dataPrivacy')}</Txt>
        <Txt variant="tiny">{t('settings.accountHint')}</Txt>
        <Button
          label={t('settings.deleteAccount')}
          variant="danger"
          disabled={business.is_demo}
          icon={<Trash2 size={15} color="#FFFFFF" />}
          onPress={() => {
            setDeletePassword('')
            setDeleteError(null)
            setDeleteOpen(true)
          }}
          fullWidth
        />
        {business.is_demo ? <Txt variant="tiny">{t('settings.demoNoDelete')}</Txt> : null}
      </Card>

      <Txt variant="tiny" center>
        {t('app.name')} · v1.0.0
      </Txt>

      <Dialog
        visible={deleteOpen}
        title={t('settings.deleteAccount')}
        description={t('settings.deleteHint')}
        onClose={() => setDeleteOpen(false)}
        footer={
          <>
            <Button label={t('common.cancel')} variant="secondary" onPress={() => setDeleteOpen(false)} />
            <Button label={t('settings.deleteConfirm')} variant="danger" loading={deleteBusy} onPress={() => void deleteAccount()} />
          </>
        }
      >
        {deleteError ? <InlineAlert tone="danger">{deleteError}</InlineAlert> : null}
        <TextField label={t('auth.password')} value={deletePassword} onChangeText={setDeletePassword} secureTextEntry autoCapitalize="none" required />
      </Dialog>
    </Page>
  )
}
