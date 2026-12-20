import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Building2, Download, Globe, Image as ImageIcon, KeyRound, Palette, Percent, Printer, ShieldCheck, Trash2, Upload, Users, Wallet } from 'lucide-react'
import { unwrap, type Schemas } from '@managie/api-client'
import { Badge, Button, Card, Dialog, Field, InlineAlert, Input, PageHeader, Select, Switch, useToast } from '@managie/ui-web'
import type { Locale } from '@managie/i18n'
import { api, fetchApiBlob, removeBusinessLogo, uploadBusinessLogo } from '@/lib/api'
import { errorMessage, roleLabel, todayIsoDate } from '@/lib/format'
import { downloadBlob, getBrandLogoDataUrl, invalidateBusinessLogoCache } from '@/lib/print'
import { PrintSettingsPanel } from '@/components/PrintSettingsPanel'
import { useI18n } from '@/lib/i18n'
import { useSession } from '@/lib/session'
import { useTheme, type ThemeMode } from '@/lib/theme'
import { getPrinterTarget, isTauri, openCashDrawer, printEscPos, rasterizeLogo, setPrinterTarget } from '@/lib/desktop'

type Business = Schemas['Business']
type TaxRateRow = Schemas['TaxRateRow']

type Tab = 'company' | 'tax' | 'appearance' | 'print' | 'team' | 'security'

interface BusinessForm {
  name: string
  business_type: string
  legal_form: string
  capital: string
  address: string
  city: string
  phone: string
  email: string
  ice: string
  if_number: string
  rc: string
  rc_tribunal: string
  patente: string
  cnss: string
  rib: string
  subject_to_tva: boolean
  default_tax_mode: string
  allow_negative_stock: boolean
  invoice_prefix: string
}

function toForm(business: Business): BusinessForm {
  return {
    name: business.name,
    business_type: business.business_type,
    legal_form: business.legal_form ?? '',
    capital: business.capital ?? '',
    address: business.address ?? '',
    city: business.city ?? '',
    phone: business.phone ?? '',
    email: business.email ?? '',
    ice: business.ice ?? '',
    if_number: business.if_number ?? '',
    rc: business.rc ?? '',
    rc_tribunal: business.rc_tribunal ?? '',
    patente: business.patente ?? '',
    cnss: business.cnss ?? '',
    rib: business.rib ?? '',
    subject_to_tva: business.subject_to_tva,
    default_tax_mode: business.default_tax_mode,
    allow_negative_stock: business.allow_negative_stock,
    invoice_prefix: business.invoice_prefix,
  }
}

const TYPES = ['epicerie', 'superette', 'boutique', 'quincaillerie', 'grossiste', 'distributeur'] as const

export function SettingsPage() {
  const { t, locale, setLocale, money, dateTime } = useI18n()
  const { business, role, hasPin, setBusiness, reload, setHasPin, user, logout } = useSession()
  const { mode, setMode } = useTheme()
  const toast = useToast()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [tab, setTab] = useState<Tab>('company')
  const [form, setForm] = useState<BusinessForm | null>(business ? toForm(business) : null)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  // tax rates
  const ratesQuery = useQuery({ queryKey: ['tax-rates'], queryFn: async () => unwrap(await api.GET('/v1/tax-rates')) })
  const [rateId, setRateId] = useState('')
  const [rateLabel, setRateLabel] = useState('')
  const [rateValue, setRateValue] = useState('')
  const [rateFrom, setRateFrom] = useState(todayIsoDate())
  const [rateError, setRateError] = useState<string | null>(null)
  // members
  const membersQuery = useQuery({ queryKey: ['members'], enabled: tab === 'team', queryFn: async () => unwrap(await api.GET('/v1/members')) })
  // pin
  const [pin, setPin] = useState('')
  const [pinError, setPinError] = useState<string | null>(null)
  const [pinBusy, setPinBusy] = useState(false)
  // delete account
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deletePassword, setDeletePassword] = useState('')
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [printer, setPrinter] = useState(getPrinterTarget())
  const [printerBusy, setPrinterBusy] = useState(false)
  // business logo
  const logoInputRef = useRef<HTMLInputElement>(null)
  const logoObjectUrlRef = useRef<string | null>(null)
  const [logoUrl, setLogoUrl] = useState<string | null>(null)
  const [logoLoading, setLogoLoading] = useState(false)
  const [logoBusy, setLogoBusy] = useState(false)
  const [logoError, setLogoError] = useState<string | null>(null)

  useEffect(() => {
    if (business) setForm(toForm(business))
  }, [business])

  useEffect(() => {
    let cancelled = false
    const clearPreview = () => {
      if (logoObjectUrlRef.current) {
        URL.revokeObjectURL(logoObjectUrlRef.current)
        logoObjectUrlRef.current = null
      }
    }
    clearPreview()
    setLogoUrl(null)
    setLogoError(null)
    if (!business?.id) return
    setLogoLoading(true)
    void fetchApiBlob('/v1/businesses/current/logo')
      .then((blob) => {
        if (cancelled) return
        if (!blob.size) return
        clearPreview()
        const url = URL.createObjectURL(blob)
        logoObjectUrlRef.current = url
        setLogoUrl(url)
      })
      .catch(() => {
        // 404 = no custom logo yet; brand fallback is shown.
      })
      .finally(() => {
        if (!cancelled) setLogoLoading(false)
      })
    return () => {
      cancelled = true
      clearPreview()
    }
  }, [business?.id])

  const showLogoError = (message: string) => {
    setLogoError(message)
    toast.error(message)
  }

  const pickLogoFile = async (file: File | undefined) => {
    if (!file) return
    setLogoError(null)
    const isPng = file.type === 'image/png' || /\.png$/i.test(file.name)
    const isJpeg = file.type === 'image/jpeg' || /\.jpe?g$/i.test(file.name)
    if (!isPng && !isJpeg) {
      showLogoError(t('settings.logoInvalid'))
      return
    }
    if (file.size > 1_048_576) {
      showLogoError(t('settings.logoTooLarge'))
      return
    }
    setLogoBusy(true)
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result))
        reader.onerror = () => reject(new Error('read failed'))
        reader.readAsDataURL(file)
      })
      const image = new Image()
      image.src = dataUrl
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve()
        image.onerror = () => reject(new Error('invalid image'))
      })
      if (image.naturalWidth > 4096 || image.naturalHeight > 4096) {
        showLogoError(t('settings.logoTooWide'))
        return
      }
      const comma = dataUrl.indexOf(',')
      if (comma < 0) throw new Error('invalid data url')
      await uploadBusinessLogo(dataUrl.slice(comma + 1))
      invalidateBusinessLogoCache()
      if (logoObjectUrlRef.current) {
        URL.revokeObjectURL(logoObjectUrlRef.current)
        logoObjectUrlRef.current = null
      }
      setLogoUrl(dataUrl)
      toast.success(t('settings.logoUpdated'))
      await queryClient.invalidateQueries()
    } catch (err) {
      showLogoError(errorMessage(t, err))
    } finally {
      setLogoBusy(false)
    }
  }

  const clearLogo = async () => {
    setLogoError(null)
    setLogoBusy(true)
    try {
      await removeBusinessLogo()
      invalidateBusinessLogoCache()
      if (logoObjectUrlRef.current) {
        URL.revokeObjectURL(logoObjectUrlRef.current)
        logoObjectUrlRef.current = null
      }
      setLogoUrl(null)
      toast.success(t('settings.logoRemoved'))
      await queryClient.invalidateQueries()
    } catch (err) {
      showLogoError(errorMessage(t, err))
    } finally {
      setLogoBusy(false)
    }
  }

  const testPrint = async () => {
    setPrinterBusy(true)
    try {
      const logoUrl = (await getBrandLogoDataUrl()) ?? ''
      const logo = await rasterizeLogo(logoUrl)
      await printEscPos(
        [
          business?.name ?? 'managie.ma',
          t('settings.testPrint'),
          dateTime(new Date().toISOString()),
          t('print.poweredBy'),
        ],
        { target: printer.trim(), cut: true, codepage: locale === 'ar' ? 'cp864' : 'cp1252', logo },
      )
      toast.success(t('settings.testPrintDone'))
    } catch (err) {
      toast.error(errorMessage(t, err))
    } finally {
      setPrinterBusy(false)
    }
  }

  const testDrawer = async () => {
    setPrinterBusy(true)
    try {
      await openCashDrawer(printer.trim())
      toast.success(t('settings.drawerOpened'))
    } catch (err) {
      toast.error(errorMessage(t, err))
    } finally {
      setPrinterBusy(false)
    }
  }

  const canManage = role === 'owner' || role === 'manager'
  const rates = ratesQuery.data ?? []
  const members = membersQuery.data ?? []

  const sortedRates = useMemo(() => rates.slice().sort((a, b) => b.effective_from.localeCompare(a.effective_from) || b.rate_bp - a.rate_bp), [rates])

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
      const body = {
        name: form.name.trim(),
        legal_form: form.legal_form.trim() || null,
        capital: form.capital.trim() || null,
        address: form.address.trim() || null,
        city: form.city.trim() || null,
        ice: form.ice.trim() || null,
        if_number: form.if_number.trim() || null,
        rc: form.rc.trim() || null,
        rc_tribunal: form.rc_tribunal.trim() || null,
        patente: form.patente.trim() || null,
        cnss: form.cnss.trim() || null,
        rib: form.rib.trim() || null,
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
        subject_to_tva: form.subject_to_tva,
        business_type: form.business_type,
        default_tax_mode: form.default_tax_mode,
        allow_negative_stock: form.allow_negative_stock,
        invoice_prefix: form.invoice_prefix.trim() || 'FA',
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
    try {
      unwrap(await api.DELETE('/v1/tax-rates/{id}', { params: { path: { id: rate.id }, query: { effective_from: rate.effective_from } } }))
      toast.success(t('settings.done'))
      await queryClient.invalidateQueries()
    } catch (err) {
      toast.error(errorMessage(t, err))
    }
  }

  const setPinCode = async () => {
    setPinError(null)
    if (!/^\d{4,8}$/.test(pin)) {
      setPinError(t('settings.pinHint'))
      return
    }
    setPinBusy(true)
    try {
      await api.POST('/v1/auth/pin', { body: { pin } })
      setHasPin(true)
      toast.success(t('settings.pinSet'))
      setPin('')
    } catch (err) {
      setPinError(errorMessage(t, err))
    } finally {
      setPinBusy(false)
    }
  }

  const clearPin = async () => {
    setPinBusy(true)
    try {
      await api.DELETE('/v1/auth/pin')
      setHasPin(false)
      toast.success(t('settings.pinCleared'))
    } catch (err) {
      setPinError(errorMessage(t, err))
    } finally {
      setPinBusy(false)
    }
  }

  const verifyPin = async () => {
    setPinError(null)
    setPinBusy(true)
    try {
      const result = unwrap(await api.POST('/v1/auth/pin/verify', { body: { pin } }))
      if (result.ok) toast.success(t('settings.pinOk'))
      else setPinError(t('settings.pinHint'))
    } catch (err) {
      setPinError(errorMessage(t, err))
    } finally {
      setPinBusy(false)
    }
  }

  const deleteAccount = async () => {
    setDeleteError(null)
    setDeleteBusy(true)
    try {
      await api.DELETE('/v1/account', { body: { password: deletePassword || null } })
      await logout()
      toast.success(t('settings.accountDeleted'))
      void navigate({ to: '/login' })
    } catch (err) {
      setDeleteError(errorMessage(t, err))
    } finally {
      setDeleteBusy(false)
    }
  }

  const exportData = async () => {
    try {
      const blob = await fetchApiBlob('/v1/reports/export.json')
      downloadBlob(blob, 'managie-donnees.json')
      toast.success(t('settings.exported'))
    } catch (err) {
      toast.error(errorMessage(t, err))
    }
  }

  const TABS: { id: Tab; label: string; icon: typeof Building2 }[] = [
    { id: 'company', label: t('settings.company'), icon: Building2 },
    { id: 'tax', label: t('settings.tva'), icon: Percent },
    { id: 'appearance', label: t('settings.appearance'), icon: Palette },
    { id: 'print', label: t('print.printingTab'), icon: Printer },
    { id: 'team', label: t('settings.team'), icon: Users },
    { id: 'security', label: t('settings.security'), icon: ShieldCheck },
  ]

  if (!form || !business) {
    return (
      <div className="page">
        <PageHeader title={t('settings.title')} />
        <InlineAlert tone="warning">{t('common.loading')}</InlineAlert>
      </div>
    )
  }

  const update = (patch: Partial<BusinessForm>) => setForm({ ...form, ...patch })

  return (
    <div className="page">
      <PageHeader title={t('settings.title')} description={t('settings.subtitle')} />
      <div className="tabs" role="tablist" aria-label={t('settings.title')}>
        {TABS.map((item) => {
          const Icon = item.icon
          return (
            <button key={item.id} type="button" role="tab" className="tab" aria-selected={tab === item.id} onClick={() => setTab(item.id)} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Icon className="icon" aria-hidden="true" />
              {item.label}
            </button>
          )
        })}
      </div>

      {tab === 'company' ? (
        <div className="stack-lg">
          <Card className="stack">
            <div className="row-between" style={{ alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
              <div>
                <h2 className="section-title">{t('settings.logoTitle')}</h2>
                <p className="small muted" style={{ marginTop: 4 }}>
                  {t('settings.logoHint')}
                </p>
              </div>
              {canManage ? (
                <div className="row" style={{ gap: 8 }}>
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/png,image/jpeg"
                    style={{ display: 'none' }}
                    onChange={(event) => {
                      const file = event.target.files?.[0]
                      event.target.value = ''
                      void pickLogoFile(file)
                    }}
                  />
                  <Button
                    variant="secondary"
                    icon={<Upload className="icon" aria-hidden="true" />}
                    loading={logoBusy}
                    onClick={() => logoInputRef.current?.click()}
                  >
                    {logoUrl ? t('settings.logoReplace') : t('settings.logoUpload')}
                  </Button>
                  {logoUrl ? (
                    <Button
                      variant="ghost"
                      icon={<Trash2 className="icon" aria-hidden="true" />}
                      disabled={logoBusy}
                      onClick={() => void clearLogo()}
                    >
                      {t('settings.logoRemove')}
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </div>
            {logoError ? <InlineAlert tone="danger">{logoError}</InlineAlert> : null}
            <div className="row" style={{ gap: 16, alignItems: 'center' }}>
              <div
                style={{
                  width: 180,
                  height: 96,
                  borderRadius: 12,
                  border: '1px solid var(--m-border)',
                  background: 'var(--m-surface-2, var(--m-surface))',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  overflow: 'hidden',
                  flexShrink: 0,
                }}
              >
                {logoUrl ? (
                  <img src={logoUrl} alt={t('settings.logoPreviewAlt')} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
                ) : logoLoading ? (
                  <span className="small muted">{t('common.loading')}</span>
                ) : (
                  <span className="row" style={{ gap: 6 }}>
                    <ImageIcon className="icon" aria-hidden="true" />
                    <span className="small muted">managie.ma</span>
                  </span>
                )}
              </div>
              <p className="small muted" style={{ margin: 0, flex: 1, minWidth: 200 }}>
                {logoUrl ? '' : t('settings.logoNone')}
              </p>
            </div>
          </Card>
          <Card className="stack-lg">
            <div>
              <h2 className="section-title">{t('settings.company')}</h2>
              <p className="text-2 small" style={{ marginTop: 4 }}>
                {t('settings.descriptions.company')}
              </p>
            </div>
            {formError ? <InlineAlert tone="danger">{formError}</InlineAlert> : null}
            <div className="form-grid-3">
              <Field label={t('settings.companyName')} htmlFor="s-name" required>
                <Input id="s-name" value={form.name} disabled={!canManage} onChange={(event) => update({ name: event.target.value })} />
              </Field>
              <Field label={t('settings.businessType')} htmlFor="s-type">
                <Select id="s-type" value={form.business_type} disabled={!canManage} onChange={(event) => update({ business_type: event.target.value })}>
                  {TYPES.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={t('settings.legalForm')} htmlFor="s-legal">
                <Input id="s-legal" value={form.legal_form} disabled={!canManage} onChange={(event) => update({ legal_form: event.target.value })} placeholder="SARL AU" />
              </Field>
              <Field label={t('settings.capital')} htmlFor="s-capital">
                <Input id="s-capital" value={form.capital} disabled={!canManage} onChange={(event) => update({ capital: event.target.value })} placeholder="100 000 DH" />
              </Field>
              <Field label={t('settings.address')} htmlFor="s-address" className="span-2">
                <Input id="s-address" value={form.address} disabled={!canManage} onChange={(event) => update({ address: event.target.value })} />
              </Field>
              <Field label={t('settings.city')} htmlFor="s-city">
                <Input id="s-city" value={form.city} disabled={!canManage} onChange={(event) => update({ city: event.target.value })} />
              </Field>
              <Field label={t('settings.phone')} htmlFor="s-phone">
                <Input id="s-phone" type="tel" value={form.phone} disabled={!canManage} onChange={(event) => update({ phone: event.target.value })} />
              </Field>
              <Field label={t('settings.email')} htmlFor="s-email">
                <Input id="s-email" type="email" value={form.email} disabled={!canManage} onChange={(event) => update({ email: event.target.value })} />
              </Field>
              <Field label={t('settings.ice')} htmlFor="s-ice">
                <Input id="s-ice" inputMode="numeric" value={form.ice} disabled={!canManage} onChange={(event) => update({ ice: event.target.value })} />
              </Field>
              <Field label={t('settings.ifNumber')} htmlFor="s-if">
                <Input id="s-if" value={form.if_number} disabled={!canManage} onChange={(event) => update({ if_number: event.target.value })} />
              </Field>
              <Field label={t('settings.rc')} htmlFor="s-rc">
                <Input id="s-rc" value={form.rc} disabled={!canManage} onChange={(event) => update({ rc: event.target.value })} />
              </Field>
              <Field label={t('settings.rcTribunal')} htmlFor="s-tribunal">
                <Input id="s-tribunal" value={form.rc_tribunal} disabled={!canManage} onChange={(event) => update({ rc_tribunal: event.target.value })} />
              </Field>
              <Field label={t('settings.patente')} htmlFor="s-patente">
                <Input id="s-patente" value={form.patente} disabled={!canManage} onChange={(event) => update({ patente: event.target.value })} />
              </Field>
              <Field label={t('settings.cnss')} htmlFor="s-cnss">
                <Input id="s-cnss" value={form.cnss} disabled={!canManage} onChange={(event) => update({ cnss: event.target.value })} />
              </Field>
              <Field label={t('settings.rib')} htmlFor="s-rib">
                <Input id="s-rib" value={form.rib} disabled={!canManage} onChange={(event) => update({ rib: event.target.value })} />
              </Field>
              <Field label={t('settings.invoicePrefix')} htmlFor="s-prefix">
                <Input id="s-prefix" value={form.invoice_prefix} disabled={!canManage} onChange={(event) => update({ invoice_prefix: event.target.value })} />
              </Field>
            </div>
            {canManage ? (
              <div className="row" style={{ justifyContent: 'flex-end' }}>
                <Button loading={saving} onClick={() => void saveBusiness()}>
                  {t('common.save')}
                </Button>
              </div>
            ) : (
              <InlineAlert tone="info">{t('errors.forbidden')}</InlineAlert>
            )}
          </Card>
        </div>
      ) : null}

      {tab === 'tax' ? (
        <div className="stack-lg">
          <Card className="stack">
            <h2 className="section-title">{t('settings.taxRates')}</h2>
            <Switch checked={form.subject_to_tva} disabled={!canManage} onChange={(value) => update({ subject_to_tva: value })} label={t('settings.subjectToTva')} description={t('settings.subjectToTvaHint')} />
            <Field label={t('settings.defaultTaxMode')} htmlFor="s-taxmode">
              <Select id="s-taxmode" value={form.default_tax_mode} disabled={!canManage} onChange={(event) => update({ default_tax_mode: event.target.value })}>
                <option value="ttc">{t('settings.taxModeTtc')}</option>
                <option value="ht">{t('settings.taxModeHt')}</option>
              </Select>
            </Field>
            <Switch checked={form.allow_negative_stock} disabled={!canManage} onChange={(value) => update({ allow_negative_stock: value })} label={t('settings.allowNegativeStock')} description={t('settings.allowNegativeStockHint')} />
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <Button loading={saving} onClick={() => void saveBusiness()} disabled={!canManage}>
                {t('common.save')}
              </Button>
            </div>
          </Card>
          <Card className="card-flush">
            <div className="card-pad">
              <h2 className="section-title">{t('settings.taxRates')}</h2>
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>{t('settings.rateLabel')}</th>
                    <th>{t('settings.rate')}</th>
                    <th>{t('settings.effectiveFrom')}</th>
                    <th>
                      <span className="sr-only">{t('common.actions')}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {sortedRates.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="muted">
                        {t('settings.noRates')}
                      </td>
                    </tr>
                  ) : (
                    sortedRates.map((rate) => (
                      <tr key={`${rate.id}-${rate.effective_from}`}>
                        <td>
                          <strong>{rate.label}</strong>
                          <span className="small muted mono"> · {rate.id}</span>
                        </td>
                        <td className="mono">{rate.rate_bp / 100} %</td>
                        <td className="mono">{rate.effective_from}</td>
                        <td>
                          <div className="table-actions">
                            <button type="button" className="link-btn small" onClick={() => void deleteRate(rate)}>
                              {t('settings.deleteRate')}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <div className="card-pad stack" style={{ borderTop: '1px solid var(--m-border)' }}>
              <p className="field-label">{t('settings.ratesAdd')}</p>
              {rateError ? <InlineAlert tone="danger">{rateError}</InlineAlert> : null}
              <div className="form-grid">
                <Field label="ID" htmlFor="r-id">
                  <Input id="r-id" value={rateId} onChange={(event) => setRateId(event.target.value)} placeholder="tva_custom" />
                </Field>
                <Field label={t('settings.rateLabel')} htmlFor="r-label">
                  <Input id="r-label" value={rateLabel} onChange={(event) => setRateLabel(event.target.value)} placeholder="TVA 20 %" />
                </Field>
                <Field label={t('settings.rateValue')} htmlFor="r-value">
                  <Input id="r-value" inputMode="decimal" value={rateValue} onChange={(event) => setRateValue(event.target.value)} placeholder="20" />
                </Field>
                <Field label={t('settings.effectiveFrom')} htmlFor="r-from">
                  <Input id="r-from" type="date" value={rateFrom} onChange={(event) => setRateFrom(event.target.value)} />
                </Field>
              </div>
              <div className="row" style={{ justifyContent: 'flex-end' }}>
                <Button variant="secondary" loading={saving} onClick={() => void addRate()} disabled={!canManage}>
                  {t('settings.ratesAdd')}
                </Button>
              </div>
            </div>
          </Card>
          <p className="small muted">{t('settings.descriptions.sales')}</p>
        </div>
      ) : null}

      {tab === 'appearance' ? (
        <Card className="stack-lg">
          <h2 className="section-title">{t('settings.appearance')}</h2>
          <div className="form-grid">
            <Field label={t('settings.language')} htmlFor="s-lang" hint={t('settings.descriptions.language')}>
              <Select id="s-lang" value={locale} onChange={(event) => setLocale(event.target.value as Locale)}>
                <option value="fr">Français</option>
                <option value="ar">العربية</option>
                <option value="en">English</option>
              </Select>
            </Field>
            <Field label={t('settings.mode')} htmlFor="s-theme" hint={t('settings.descriptions.appearance')}>
              <Select id="s-theme" value={mode} onChange={(event) => setMode(event.target.value as ThemeMode)}>
                <option value="light">{t('settings.light')}</option>
                <option value="dark">{t('settings.dark')}</option>
                <option value="system">{t('settings.system')}</option>
              </Select>
            </Field>
          </div>
          <Field label={t('settings.printer')} htmlFor="s-printer" hint={t('settings.descriptions.printer')}>
            <div className="stack">
              <div className="row">
                <Input id="s-printer" className="grow" value={printer} onChange={(event) => setPrinter(event.target.value)} placeholder="tcp://192.168.1.50:9100" />
                <Button
                  variant="secondary"
                  onClick={() => {
                    setPrinterTarget(printer)
                    setPrinter(getPrinterTarget())
                    toast.success(t('settings.printerSaved'))
                  }}
                >
                  {t('common.save')}
                </Button>
              </div>
              {isTauri() ? (
                <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                  <Button
                    variant="secondary"
                    icon={<Printer className="icon" aria-hidden="true" />}
                    loading={printerBusy}
                    disabled={!printer.trim()}
                    onClick={() => void testPrint()}
                  >
                    {t('settings.testPrint')}
                  </Button>
                  <Button
                    variant="secondary"
                    icon={<Wallet className="icon" aria-hidden="true" />}
                    loading={printerBusy}
                    disabled={!printer.trim()}
                    onClick={() => void testDrawer()}
                  >
                    {t('settings.openDrawer')}
                  </Button>
                </div>
              ) : null}
            </div>
          </Field>
          <div className="row">
            <Badge tone="neutral" icon={<Globe className="icon" aria-hidden="true" />}>
              {locale === 'ar' ? 'RTL' : 'LTR'} · {locale.toUpperCase()}
            </Badge>
            <Badge tone="info">{money(0)}</Badge>
          </div>
        </Card>
      ) : null}

      {tab === 'print' ? <PrintSettingsPanel /> : null}

      {tab === 'team' ? (
        <Card className="stack-lg">
          <div>
            <h2 className="section-title">{t('settings.members')}</h2>
            <p className="small muted">{t('settings.inviteHint')}</p>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t('auth.name')}</th>
                  <th>{t('auth.email')}</th>
                  <th>{t('settings.role')}</th>
                  <th>{t('settings.pin')}</th>
                </tr>
              </thead>
              <tbody>
                {members.map((member) => (
                  <tr key={member.id}>
                    <td>
                      <strong>{member.name}</strong>
                      {member.id === user?.id ? <span className="small muted"> · {t('settings.profile')}</span> : null}
                    </td>
                    <td>{member.email}</td>
                    <td>
                      <Badge tone={member.role === 'owner' ? 'info' : 'neutral'}>{roleLabel(t, member.role)}</Badge>
                    </td>
                    <td>{member.has_pin ? <Badge tone="success">PIN</Badge> : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}

      {tab === 'security' ? (
        <div className="stack-lg">
          <Card className="stack">
            <h2 className="section-title">{t('settings.pin')}</h2>
            <p className="small muted">{t('settings.pinHint')}</p>
            {pinError ? <InlineAlert tone="danger">{pinError}</InlineAlert> : null}
            <div className="row" style={{ alignItems: 'flex-end' }}>
              <Field label="PIN" htmlFor="s-pin" className="grow" hint={hasPin ? 'PIN défini' : 'Aucun PIN'}>
                <Input id="s-pin" type="password" inputMode="numeric" autoComplete="off" maxLength={8} value={pin} onChange={(event) => setPin(event.target.value)} />
              </Field>
              <Button loading={pinBusy} onClick={() => void setPinCode()}>
                {t('settings.setPin')}
              </Button>
              <Button variant="secondary" loading={pinBusy} onClick={() => void verifyPin()}>
                {t('settings.verifyPin')}
              </Button>
              {hasPin ? (
                <Button variant="ghost" loading={pinBusy} onClick={() => void clearPin()}>
                  {t('settings.clearPin')}
                </Button>
              ) : null}
            </div>
          </Card>
          <Card className="stack">
            <h2 className="section-title">{t('settings.dataPrivacy')}</h2>
            <p className="small muted">{t('settings.accountHint')}</p>
            <div className="row">
              <Button variant="secondary" icon={<Download className="icon" aria-hidden="true" />} onClick={() => void exportData()}>
                {t('settings.exportData')}
              </Button>
              <Button
                variant="danger"
                icon={<Trash2 className="icon" aria-hidden="true" />}
                disabled={business.is_demo}
                onClick={() => {
                  setDeletePassword('')
                  setDeleteError(null)
                  setDeleteOpen(true)
                }}
              >
                {t('settings.deleteAccount')}
              </Button>
            </div>
            <p className="small muted">{business.is_demo ? t('settings.demoNoDelete') : t('settings.deleteHint')}</p>
          </Card>
          <Card className="stack">
            <h2 className="section-title">{t('settings.profile')}</h2>
            <div className="row">
              <Badge tone="neutral" icon={<KeyRound className="icon" aria-hidden="true" />}>
                {user?.email}
              </Badge>
              <Button variant="secondary" onClick={() => void logout().then(() => navigate({ to: '/login' }))}>
                {t('shell.signOut')}
              </Button>
            </div>
          </Card>
        </div>
      ) : null}

      <Dialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={t('settings.deleteAccount')}
        description={t('settings.deleteHint')}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button variant="danger" loading={deleteBusy} onClick={() => void deleteAccount()}>
              {t('settings.deleteConfirm')}
            </Button>
          </>
        }
      >
        {deleteError ? <InlineAlert tone="danger">{deleteError}</InlineAlert> : null}
        <Field label={t('auth.password')} htmlFor="del-password" required>
          <Input id="del-password" type="password" autoComplete="current-password" value={deletePassword} onChange={(event) => setDeletePassword(event.target.value)} autoFocus />
        </Field>
      </Dialog>
    </div>
  )
}
