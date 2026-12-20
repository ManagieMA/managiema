import { useMemo, useState } from 'react'
import { Printer, Plus, Trash2 } from 'lucide-react'
import { unwrap, type Schemas } from '@managie/api-client'
import { renderReceiptHtml } from '@managie/receipt'
import { Badge, Button, Card, Field, InlineAlert, Input, Select, Switch, useToast } from '@managie/ui-web'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/format'
import { useI18n } from '@/lib/i18n'
import { useSession } from '@/lib/session'
import { getBusinessLogoDataUrl } from '@/lib/print'
import { isTauri } from '@/lib/desktop'
import {
  DOC_TYPES,
  PAPER_WIDTHS,
  TEMPLATES,
  dotsForPaper,
  getDeviceDefaultProfileId,
  newPrinterProfile,
  parsePrintSettings,
  resolveActiveProfile,
  serializePrintSettings,
  setDeviceDefaultProfileId,
  type DocType,
  type PrintSettings,
  type PrinterProfile,
} from '@/lib/print-settings'
import { layoutForTicket, printLayout, ticketDataFromSale } from '@/lib/ticket-print'

type Business = Schemas['Business']

const DOC_LABEL: Record<DocType, string> = {
  ticket: 'print.docTicket',
  payment_receipt: 'print.docPaymentReceipt',
  invoice: 'print.docInvoice',
  quote: 'print.docQuote',
  delivery_note: 'print.docDeliveryNote',
}

/** Example ticket used only for the Settings preview and the test print. */
function sampleDetail(business: Business) {
  return {
    sale: {
      id: '00000000-0000-0000-0000-000000000000',
      ref_: 'V-2026-0001',
      at: new Date().toISOString(),
      customer_id: null,
      subtotal: 3208,
      tax: 642,
      total: 3850,
      paid: 2000,
      change_due: 0,
      payment_method: 'credit',
    },
    lines: [
      { name: 'Lait frais 1 L', quantity_milli: 2000, unit_price: 1250, tax_bp: 2000, net: 2083, tax: 417, gross: 2500 },
      { name: 'Tomates', quantity_milli: 750, unit_price: 1800, tax_bp: 2000, net: 1125, tax: 225, gross: 1350 },
    ],
    payments: [{ method: 'cash', amount: 2000 }],
    businessName: business.name,
  }
}

export function PrintSettingsPanel() {
  const { t } = useI18n()
  const { business, setBusiness } = useSession()
  const toast = useToast()
  const [settings, setSettings] = useState<PrintSettings>(() => parsePrintSettings(business?.print_settings))
  const [logoUrl, setLogoUrl] = useState<string | null>(null)
  const [logoLoaded, setLogoLoaded] = useState(false)
  const [previewWidth, setPreviewWidth] = useState<number>(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [deviceDefault, setDeviceDefault] = useState<string>(() => getDeviceDefaultProfileId(business?.id) ?? '')

  if (!logoLoaded && business) {
    setLogoLoaded(true)
    void getBusinessLogoDataUrl(business.id).then((url) => setLogoUrl(url))
  }

  const patch = (next: Partial<PrintSettings>) => setSettings((current) => ({ ...current, ...next }))

  const updateProfile = (id: string, change: Partial<PrinterProfile>) =>
    setSettings((current) => ({
      ...current,
      profiles: current.profiles.map((p) => (p.id === id ? { ...p, ...change } : p)),
    }))

  const addProfile = () =>
    setSettings((current) => ({
      ...current,
      profiles: [
        ...current.profiles,
        newPrinterProfile({
          name: `${t('print.printerName')} ${current.profiles.length + 1}`,
          connection: 'lan',
          target: 'tcp://192.168.1.50:9100',
          paperWidth: 80,
        }),
      ],
    }))

  const removeProfile = (id: string) =>
    setSettings((current) => ({
      ...current,
      profiles: current.profiles.filter((p) => p.id !== id),
      businessFallbackId: current.businessFallbackId === id ? null : current.businessFallbackId,
    }))

  const previewLayout = useMemo(() => {
    if (!business) return null
    const templateWidth = settings.templates.ticket
    const effectiveWidth = previewWidth || (templateWidth === 'compact' ? 58 : templateWidth === 'detaille' ? 148 : 80)
    const data = ticketDataFromSale(sampleDetail(business), business, {
      logoDataUrl: logoUrl,
      amountDue: settings.showPayments ? 1850 : 0,
      payUrl: 'https://pay.managie.ma/p/Exemple0000000000000000',
      deadline: '2027-01-15',
      customerName: 'Client exemple',
    })
    return layoutForTicket(data, settings, 'ticket', effectiveWidth as 58 | 80 | 148 | 210)
  }, [business, settings, previewWidth, logoUrl])

  const previewHtml = useMemo(() => (previewLayout ? renderReceiptHtml(previewLayout) : ''), [previewLayout])

  if (!business) return null

  const save = async () => {
    setError(null)
    setBusy(true)
    try {
      if (deviceDefault) setDeviceDefaultProfileId(business.id, deviceDefault)
      else setDeviceDefaultProfileId(business.id, null)
      const body = {
        name: business.name,
        legal_form: business.legal_form ?? null,
        capital: business.capital ?? null,
        address: business.address ?? null,
        city: business.city ?? null,
        ice: business.ice ?? null,
        if_number: business.if_number ?? null,
        rc: business.rc ?? null,
        rc_tribunal: business.rc_tribunal ?? null,
        patente: business.patente ?? null,
        cnss: business.cnss ?? null,
        rib: business.rib ?? null,
        phone: business.phone ?? null,
        email: business.email ?? null,
        subject_to_tva: business.subject_to_tva,
        business_type: business.business_type,
        default_tax_mode: business.default_tax_mode,
        allow_negative_stock: business.allow_negative_stock,
        credit_policy: business.credit_policy,
        modules: business.modules,
        invoice_prefix: business.invoice_prefix,
        pay_provider: business.pay_provider,
        pay_deadline_days: business.pay_deadline_days,
        print_settings: serializePrintSettings(settings),
      }
      const saved = unwrap(await api.PATCH('/v1/businesses/current', { body: body as never })) as Business
      setBusiness(saved)
      toast.success(t('print.saved'))
    } catch (err) {
      setError(errorMessage(t, err))
    } finally {
      setBusy(false)
    }
  }

  const testPrint = async () => {
    if (!previewLayout) return
    setError(null)
    try {
      const profile = resolveActiveProfile(settings, business.id)
      await printLayout(previewLayout, { profile, paperWidth: previewLayout.paperWidth, openDrawer: false })
      if (!(isTauri() && profile && profile.mode === 'raster' && (profile.paperWidth === 58 || profile.paperWidth === 80))) {
        toast.info(t('print.testPrintHint'))
      }
    } catch (err) {
      setError(errorMessage(t, err))
    }
  }

  const previewWidthValue = previewWidth || (settings.templates.ticket === 'compact' ? 58 : settings.templates.ticket === 'detaille' ? 148 : 80)

  return (
    <div className="stack-lg">
      {error ? <InlineAlert tone="danger">{error}</InlineAlert> : null}

      <Card className="stack-lg">
        <div>
          <h2 className="section-title">{t('print.printerProfiles')}</h2>
          <p className="small muted">{t('print.printerProfilesHint')}</p>
        </div>
        {settings.profiles.length === 0 ? (
          <InlineAlert tone="info">{t('print.noPrinter')}</InlineAlert>
        ) : (
          <div className="stack-lg">
            {settings.profiles.map((profile) => (
              <div key={profile.id} className="card stack" style={{ padding: 14 }}>
                <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
                  <strong>{profile.name || t('print.printerName')}</strong>
                  <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                    {deviceDefault === profile.id ? <Badge tone="info">{t('print.deviceDefault')}</Badge> : null}
                    {settings.businessFallbackId === profile.id ? <Badge tone="neutral">{t('print.businessFallback')}</Badge> : null}
                    <Button variant="ghost" size="sm" icon={<Trash2 className="icon" aria-hidden="true" />} onClick={() => removeProfile(profile.id)}>
                      {t('print.remove')}
                    </Button>
                  </div>
                </div>
                <div className="form-grid">
                  <Field label={t('print.printerName')} htmlFor={`p-name-${profile.id}`}>
                    <Input id={`p-name-${profile.id}`} value={profile.name} onChange={(e) => updateProfile(profile.id, { name: e.target.value })} />
                  </Field>
                  <Field label={t('print.connection')} htmlFor={`p-conn-${profile.id}`}>
                    <Select id={`p-conn-${profile.id}`} value={profile.connection} onChange={(e) => updateProfile(profile.id, { connection: e.target.value as PrinterProfile['connection'] })}>
                      <option value="os">{t('print.connOs')}</option>
                      <option value="lan">{t('print.connLan')}</option>
                      <option value="usb">{t('print.connUsb')}</option>
                      <option value="bluetooth">{t('print.connBluetooth')}</option>
                    </Select>
                  </Field>
                  <Field label={t('print.target')} htmlFor={`p-target-${profile.id}`}>
                    <Input id={`p-target-${profile.id}`} value={profile.target} placeholder={t('print.targetPlaceholder')} onChange={(e) => updateProfile(profile.id, { target: e.target.value })} />
                  </Field>
                  <Field label={t('print.paperWidth')} htmlFor={`p-width-${profile.id}`}>
                    <Select
                      id={`p-width-${profile.id}`}
                      value={String(profile.paperWidth)}
                      onChange={(e) => {
                        const w = Number(e.target.value) as PrinterProfile['paperWidth']
                        updateProfile(profile.id, { paperWidth: w, printableDots: dotsForPaper(w, profile.dpi) })
                      }}
                    >
                      {PAPER_WIDTHS.map((w) => (
                        <option key={w} value={w}>{w} mm</option>
                      ))}
                    </Select>
                  </Field>
                  <Field label={t('print.dpi')} htmlFor={`p-dpi-${profile.id}`}>
                    <Input id={`p-dpi-${profile.id}`} type="number" min={72} max={600} value={profile.dpi} onChange={(e) => updateProfile(profile.id, { dpi: Math.max(72, Math.min(600, Number(e.target.value) || 203)) })} />
                  </Field>
                  <Field label={t('print.printableDots')} htmlFor={`p-dots-${profile.id}`}>
                    <Input id={`p-dots-${profile.id}`} type="number" min={128} max={832} value={profile.printableDots} onChange={(e) => updateProfile(profile.id, { printableDots: Math.max(128, Math.min(832, Number(e.target.value) || 384)) })} />
                  </Field>
                  <Field label={t('print.mode')} htmlFor={`p-mode-${profile.id}`}>
                    <Select id={`p-mode-${profile.id}`} value={profile.mode} onChange={(e) => updateProfile(profile.id, { mode: e.target.value as PrinterProfile['mode'] })}>
                      <option value="raster">{t('print.modeRaster')}</option>
                      <option value="text">{t('print.modeText')}</option>
                    </Select>
                  </Field>
                  <Field label={t('print.density')} htmlFor={`p-density-${profile.id}`}>
                    <Select id={`p-density-${profile.id}`} value={profile.density} onChange={(e) => updateProfile(profile.id, { density: e.target.value as PrinterProfile['density'] })}>
                      <option value="light">{t('print.densityLight')}</option>
                      <option value="normal">{t('print.densityNormal')}</option>
                      <option value="dark">{t('print.densityDark')}</option>
                    </Select>
                  </Field>
                  <Field label={t('print.drawerPin')} htmlFor={`p-pin-${profile.id}`}>
                    <Select id={`p-pin-${profile.id}`} value={String(profile.drawerPin)} onChange={(e) => updateProfile(profile.id, { drawerPin: e.target.value === '1' ? 1 : 0 })}>
                      <option value="0">0</option>
                      <option value="1">1</option>
                    </Select>
                  </Field>
                  <Field label={t('print.drawerPulse')} htmlFor={`p-pulse-${profile.id}`}>
                    <Input id={`p-pulse-${profile.id}`} type="number" min={20} max={500} value={profile.drawerPulseMs} onChange={(e) => updateProfile(profile.id, { drawerPulseMs: Math.max(20, Math.min(500, Number(e.target.value) || 120)) })} />
                  </Field>
                  <Field label={t('print.copies')} htmlFor={`p-copies-${profile.id}`}>
                    <Input id={`p-copies-${profile.id}`} type="number" min={1} max={5} value={profile.copies} onChange={(e) => updateProfile(profile.id, { copies: Math.max(1, Math.min(5, Number(e.target.value) || 1)) })} />
                  </Field>
                </div>
                <Switch checked={profile.cut} onChange={(v) => updateProfile(profile.id, { cut: v })} label={t('print.cut')} />
              </div>
            ))}
          </div>
        )}
        <div>
          <Button variant="secondary" icon={<Plus className="icon" aria-hidden="true" />} onClick={addProfile}>
            {t('print.addPrinter')}
          </Button>
        </div>
        {settings.profiles.length > 0 ? (
          <div className="form-grid">
            <Field label={t('print.deviceDefault')} htmlFor="print-device-default">
              <Select
                id="print-device-default"
                value={deviceDefault}
                onChange={(e) => {
                  const value = e.target.value
                  setDeviceDefault(value)
                  setDeviceDefaultProfileId(business.id, value || null)
                }}
              >
                <option value="">{t('print.none')}</option>
                {settings.profiles.map((p) => (
                  <option key={p.id} value={p.id}>{p.name || p.target || p.id}</option>
                ))}
              </Select>
            </Field>
            <Field label={t('print.businessFallback')} htmlFor="print-business-fallback">
              <Select id="print-business-fallback" value={settings.businessFallbackId ?? ''} onChange={(e) => patch({ businessFallbackId: e.target.value || null })}>
                <option value="">{t('print.none')}</option>
                {settings.profiles.map((p) => (
                  <option key={p.id} value={p.id}>{p.name || p.target || p.id}</option>
                ))}
              </Select>
            </Field>
          </div>
        ) : null}
      </Card>

      <Card className="stack-lg">
        <h2 className="section-title">{t('print.templates')}</h2>
        <div className="form-grid">
          {DOC_TYPES.map((doc) => (
            <Field key={doc} label={t(DOC_LABEL[doc])} htmlFor={`print-tpl-${doc}`}>
              <Select id={`print-tpl-${doc}`} value={settings.templates[doc]} onChange={(e) => patch({ templates: { ...settings.templates, [doc]: e.target.value as PrintSettings['templates'][DocType] } })}>
                {TEMPLATES.map((tpl) => (
                  <option key={tpl} value={tpl}>{t(`print.tpl${tpl.charAt(0).toUpperCase()}${tpl.slice(1)}`)}</option>
                ))}
              </Select>
            </Field>
          ))}
          <Field label={t('print.ticketLanguage')} htmlFor="print-lang">
            <Select id="print-lang" value={settings.language} onChange={(e) => patch({ language: e.target.value as PrintSettings['language'] })}>
              <option value="fr">{t('print.langFr')}</option>
              <option value="ar">{t('print.langAr')}</option>
              <option value="bi">{t('print.langBi')}</option>
            </Select>
          </Field>
          <Field label={t('print.fontSize')} htmlFor="print-font">
            <Select id="print-font" value={settings.fontSize} onChange={(e) => patch({ fontSize: e.target.value as PrintSettings['fontSize'] })}>
              <option value="normal">{t('print.fontNormal')}</option>
              <option value="large">{t('print.fontLarge')}</option>
            </Select>
          </Field>
          <Field label={t('print.footerText')} htmlFor="print-footer-fr">
            <Input id="print-footer-fr" value={settings.footerText} maxLength={60} onChange={(e) => patch({ footerText: e.target.value })} />
          </Field>
          <Field label={t('print.footerTextAr')} htmlFor="print-footer-ar">
            <Input id="print-footer-ar" dir="rtl" value={settings.footerTextAr} maxLength={60} onChange={(e) => patch({ footerTextAr: e.target.value })} />
          </Field>
          <Field label={t('print.returnPolicy')} htmlFor="print-return-fr">
            <Input id="print-return-fr" value={settings.returnPolicy} maxLength={90} onChange={(e) => patch({ returnPolicy: e.target.value })} />
          </Field>
          <Field label={t('print.returnPolicyAr')} htmlFor="print-return-ar">
            <Input id="print-return-ar" dir="rtl" value={settings.returnPolicyAr} maxLength={90} onChange={(e) => patch({ returnPolicyAr: e.target.value })} />
          </Field>
        </div>
        <div className="stack">
          <Switch checked={settings.showLogo} onChange={(v) => patch({ showLogo: v })} label={t('print.showLogo')} />
          <Switch checked={settings.showLegal} onChange={(v) => patch({ showLegal: v })} label={t('print.showLegal')} />
          <Switch checked={settings.showTva} onChange={(v) => patch({ showTva: v })} label={t('print.showTva')} />
          <Switch checked={settings.showPayments} onChange={(v) => patch({ showPayments: v })} label={t('print.showPayments')} />
          <Switch checked={settings.showTendered} onChange={(v) => patch({ showTendered: v })} label={t('print.showTendered')} />
          <Switch checked={settings.showBarcode} onChange={(v) => patch({ showBarcode: v })} label={t('print.showBarcode')} />
          <Switch checked={settings.showDigitalQr} onChange={(v) => patch({ showDigitalQr: v })} label={t('print.showDigitalQr')} />
          <Switch checked={settings.showPoweredBy} onChange={(v) => patch({ showPoweredBy: v })} label={t('print.showPoweredBy')} />
          <Switch checked={settings.showBalance} onChange={(v) => patch({ showBalance: v })} label={t('print.showBalance')} />
          <Switch checked={settings.archDivider} onChange={(v) => patch({ archDivider: v })} label={t('print.archDivider')} />
          <Switch checked={settings.autoDrawer} onChange={(v) => patch({ autoDrawer: v })} label={t('print.autoDrawer')} />
        </div>
        <Field label={t('print.autoPrint')} htmlFor="print-auto">
          <Select id="print-auto" value={settings.autoPrint} onChange={(e) => patch({ autoPrint: e.target.value as PrintSettings['autoPrint'] })}>
            <option value="ask">{t('print.autoAsk')}</option>
            <option value="always">{t('print.autoAlways')}</option>
            <option value="never">{t('print.autoNever')}</option>
          </Select>
        </Field>
      </Card>

      <Card className="stack">
        <div className="row-between" style={{ gap: 10, flexWrap: 'wrap' }}>
          <div>
            <h2 className="section-title" style={{ marginBottom: 2 }}>{t('print.preview')}</h2>
            <p className="small muted">{t('print.previewHint')}</p>
          </div>
          <div className="row" style={{ gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <Select aria-label={t('print.paperWidth')} value={String(previewWidthValue)} onChange={(e) => setPreviewWidth(Number(e.target.value))} style={{ width: 'auto' }}>
              {PAPER_WIDTHS.map((w) => (
                <option key={w} value={w}>{w} mm</option>
              ))}
            </Select>
            <Button variant="secondary" icon={<Printer className="icon" aria-hidden="true" />} onClick={() => void testPrint()}>
              {t('print.testPrint')}
            </Button>
          </div>
        </div>
        <div style={{ background: 'var(--m-surface-alt)', borderRadius: 14, padding: 14, display: 'flex', justifyContent: 'center', overflowX: 'auto' }}>
          <iframe
            title={t('print.preview')}
            srcDoc={previewHtml}
            style={{
              width: previewWidthValue <= 80 ? `${previewWidthValue}mm` : previewWidthValue === 148 ? '148mm' : '210mm',
              maxWidth: previewWidthValue <= 80 ? '100%' : '100%',
              height: previewWidthValue <= 80 ? 440 : 540,
              border: 0,
              borderRadius: 6,
              boxShadow: 'var(--m-shadow)',
              background: 'var(--m-surface)',
            }}
          />
        </div>
      </Card>

      <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
        <Button loading={busy} onClick={() => void save()}>
          {t('common.save')}
        </Button>
      </div>
    </div>
  )
}
