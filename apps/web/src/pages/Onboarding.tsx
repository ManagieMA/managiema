import { useEffect, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, ArrowRight, Check, Store } from 'lucide-react'
import { unwrap } from '@managie/api-client'
import { Button, Card, EmptyState, Field, Input, InlineAlert, useToast } from '@managie/ui-web'
import { api } from '@/lib/api'
import { errorMessage, parseMoneyInput, parseQtyInput, todayIsoDate } from '@/lib/format'
import { defaultTaxRateId } from '@/lib/tax'
import { useI18n } from '@/lib/i18n'
import { useSession } from '@/lib/session'

const TYPES = ['epicerie', 'superette', 'boutique', 'quincaillerie', 'grossiste', 'distributeur'] as const

interface OnboardingDraft {
  step: number
  type: string
  name: string
  city: string
  productName: string
  productPrice: string
  productStock: string
}

function loadDraft(key: string): Partial<OnboardingDraft> | null {
  try {
    const raw = window.localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as Partial<OnboardingDraft>) : null
  } catch {
    return null
  }
}

export function OnboardingPage() {
  const { t } = useI18n()
  const { business, reload, setBusiness, selectBusiness } = useSession()
  const navigate = useNavigate()
  const toast = useToast()
  const queryClient = useQueryClient()
  const draftKey = `managie.onboarding.${business?.id ?? 'new'}`
  const [draft] = useState(() => loadDraft(draftKey))
  const [step, setStep] = useState(() => {
    const saved = draft?.step
    return saved === 2 || saved === 3 ? saved : 1
  })
  const [type, setType] = useState(draft?.type ?? business?.business_type ?? 'epicerie')
  const [name, setName] = useState(draft?.name ?? business?.name ?? '')
  const [city, setCity] = useState(draft?.city ?? business?.city ?? '')
  const [productName, setProductName] = useState(draft?.productName ?? '')
  const [productPrice, setProductPrice] = useState(draft?.productPrice ?? '')
  const [productStock, setProductStock] = useState(draft?.productStock ?? '10')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const ratesQuery = useQuery({
    queryKey: ['tax-rates'],
    enabled: Boolean(business),
    queryFn: async () => unwrap(await api.GET('/v1/tax-rates')),
  })

  useEffect(() => {
    if (step >= 3) return
    try {
      const value: OnboardingDraft = { step, type, name, city, productName, productPrice, productStock }
      window.localStorage.setItem(draftKey, JSON.stringify(value))
    } catch {
      // storage unavailable
    }
  }, [draftKey, step, type, name, city, productName, productPrice, productStock])

  const markDone = () => {
    if (business) {
      try {
        window.localStorage.setItem(`managie.onboarded.${business.id}`, '1')
        window.localStorage.removeItem(draftKey)
      } catch {
        // ignore
      }
    }
  }

  const finish = async () => {
    if (!business) {
      setError(t('onboarding.errorName'))
      setStep(1)
      return
    }
    setBusy(true)
    try {
      markDone()
      await queryClient.invalidateQueries()
      void navigate({ to: '/home' })
    } finally {
      setBusy(false)
    }
  }

  const skip = () => {
    if (!business) {
      setStep(1)
      return
    }
    markDone()
    void queryClient.invalidateQueries()
    void navigate({ to: '/home' })
  }

  const saveStep1 = async () => {
    setError(null)
    const trimmed = name.trim()
    if (!trimmed) {
      setError(t('onboarding.errorName'))
      return
    }
    setBusy(true)
    try {
      if (business) {
        const updated = unwrap(
          await api.PATCH('/v1/businesses/current', {
            body: {
              name: trimmed,
              business_type: type,
              city: city.trim() || null,
              legal_form: business.legal_form ?? null,
              capital: business.capital ?? null,
              address: business.address ?? null,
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
              default_tax_mode: business.default_tax_mode,
              allow_negative_stock: business.allow_negative_stock,
              invoice_prefix: business.invoice_prefix,
            },
          }),
        )
        setBusiness(updated)
        await reload()
      } else {
        // No business yet: create one explicitly instead of PATCHing a missing /current.
        const created = unwrap(
          await api.POST('/v1/businesses', {
            body: {
              name: trimmed,
              business_type: type,
              city: city.trim() || null,
              subject_to_tva: false,
              default_tax_mode: 'ttc',
              allow_negative_stock: true,
              invoice_prefix: 'FA',
            },
          }),
        )
        await reload()
        selectBusiness(created.id)
        setBusiness(created)
      }
      setStep(2)
    } catch (err) {
      setError(errorMessage(t, err))
    } finally {
      setBusy(false)
    }
  }

  const saveProduct = async () => {
    setError(null)
    const trimmed = productName.trim()
    const price = parseMoneyInput(productPrice)
    const stock = parseQtyInput(productStock || '0')
    if (!trimmed || Number.isNaN(price) || price < 0) {
      setError(t('onboarding.errorProduct'))
      return
    }
    if (!business) {
      setError(t('onboarding.errorName'))
      setStep(1)
      return
    }
    const taxRateId = defaultTaxRateId(ratesQuery.data ?? [], business.subject_to_tva !== false, todayIsoDate())
    if (!taxRateId) {
      setError(t('settings.noRates'))
      return
    }
    setBusy(true)
    try {
      unwrap(
        await api.POST('/v1/products', {
          body: {
            name: trimmed,
            sku: '',
            barcodes: [],
            unit: 'piece',
            // No invented margin: the owner sets the purchase price later.
            purchase_price: 0,
            sell_price: price,
            tax_rate_id: taxRateId,
            min_stock_milli: 0,
            reorder_qty_milli: 0,
            active: true,
            stock_milli: Number.isNaN(stock) || stock < 0 ? 0 : stock,
          },
        }),
      )
      toast.success(t('common.saved'))
      setProductName('')
      setProductPrice('')
      setStep(3)
    } catch (err) {
      setError(errorMessage(t, err))
    } finally {
      setBusy(false)
    }
  }

  const typeLabel = (value: string) =>
    value === 'epicerie'
      ? t('onboarding.grocery')
      : value === 'superette'
        ? t('onboarding.superette')
        : value === 'boutique'
          ? t('onboarding.boutique')
          : value === 'quincaillerie'
            ? t('onboarding.hardware')
            : value === 'grossiste'
              ? t('onboarding.wholesaler')
              : t('onboarding.distributor')

  return (
    <div className="page" style={{ maxWidth: 720 }}>
      <div className="row-between">
        <div className="onboarding-steps" aria-label={t('onboarding.stepOf', { current: step, total: 3 })}>
          {[1, 2, 3].map((n) => (
            <span key={n} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span className={`step-dot${n === step ? ' active' : n < step ? ' done' : ''}`}>{n < step ? <Check className="icon" aria-hidden="true" /> : n}</span>
              {n < 3 ? <span aria-hidden="true">—</span> : null}
            </span>
          ))}
          <span>{t('onboarding.stepOf', { current: step, total: 3 })}</span>
        </div>
        {business ? (
          <Button variant="ghost" size="sm" onClick={skip}>
            {t('onboarding.skip')}
          </Button>
        ) : null}
      </div>

      {step === 1 ? (
        <Card className="stack-lg">
          <div>
            <p className="overline">{t('onboarding.overline')}</p>
            <h1 className="page-title">{t('onboarding.step1Title')}</h1>
            <p className="page-desc">{t('onboarding.step1Desc')}</p>
          </div>
          {error ? <InlineAlert tone="danger">{error}</InlineAlert> : null}
          <Field label={t('onboarding.businessName')} htmlFor="ob-name" required>
            <Input id="ob-name" value={name} onChange={(event) => setName(event.target.value)} autoFocus />
          </Field>
          <div className="type-grid" role="group" aria-label={t('onboarding.businessType')}>
            {TYPES.map((value) => (
              <button key={value} type="button" className="type-card" aria-pressed={type === value} onClick={() => setType(value)}>
                <Store className="icon" aria-hidden="true" />
                <strong>{typeLabel(value)}</strong>
              </button>
            ))}
          </div>
          <Field label={t('settings.city')} htmlFor="ob-city">
            <Input id="ob-city" value={city} onChange={(event) => setCity(event.target.value)} placeholder="Casablanca" />
          </Field>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <Button onClick={() => void saveStep1()} loading={busy} icon={<ArrowRight className="icon" aria-hidden="true" />}>
              {t('common.next')}
            </Button>
          </div>
        </Card>
      ) : null}

      {step === 2 ? (
        <Card className="stack-lg">
          <div>
            <p className="overline">{t('onboarding.stepOf', { current: 2, total: 3 })}</p>
            <h2 className="section-title">{t('onboarding.step2Title')}</h2>
            <p className="page-desc">{t('onboarding.step2Desc')}</p>
          </div>
          {error ? <InlineAlert tone="danger">{error}</InlineAlert> : null}
          <div className="form-grid">
            <Field label={t('onboarding.productName')} htmlFor="ob-product" className="span-2">
              <Input id="ob-product" value={productName} onChange={(event) => setProductName(event.target.value)} autoFocus />
            </Field>
            <Field label={`${t('onboarding.productPrice')} (DH)`} htmlFor="ob-price">
              <Input id="ob-price" inputMode="decimal" value={productPrice} onChange={(event) => setProductPrice(event.target.value)} placeholder="12,00" />
            </Field>
            <Field label={t('onboarding.productStock')} htmlFor="ob-stock">
              <Input id="ob-stock" inputMode="decimal" value={productStock} onChange={(event) => setProductStock(event.target.value)} />
            </Field>
          </div>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <Button variant="ghost" icon={<ArrowLeft className="icon" aria-hidden="true" />} onClick={() => { setError(null); setStep(1) }}>
              {t('common.back')}
            </Button>
            <div className="row">
              <Button variant="ghost" onClick={() => { setError(null); setStep(3) }}>
                {t('onboarding.skipProduct')}
              </Button>
              <Button onClick={() => void saveProduct()} loading={busy} icon={<ArrowRight className="icon" aria-hidden="true" />}>
                {t('onboarding.addProduct')}
              </Button>
            </div>
          </div>
        </Card>
      ) : null}

      {step === 3 ? (
        <Card className="stack-lg">
          <EmptyState
            arch
            icon={<Check className="icon" aria-hidden="true" />}
            title={t('onboarding.step3Title')}
            description={t('onboarding.step3Desc')}
            action={
              <div className="row" style={{ justifyContent: 'center' }}>
                <Button variant="secondary" icon={<ArrowLeft className="icon" aria-hidden="true" />} onClick={() => setStep(2)}>
                  {t('common.back')}
                </Button>
                <Button onClick={() => void finish()} loading={busy} icon={<ArrowRight className="icon" aria-hidden="true" />}>
                  {t('onboarding.startSelling')}
                </Button>
              </div>
            }
          />
        </Card>
      ) : null}
    </div>
  )
}
