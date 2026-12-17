import { useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Check, Store } from 'lucide-react'
import { unwrap } from '@managie/api-client'
import { Button, Card, EmptyState, Field, Input, useToast } from '@managie/ui-web'
import { api } from '@/lib/api'
import { errorMessage, parseMoneyInput, parseQtyInput } from '@/lib/format'
import { useI18n } from '@/lib/i18n'
import { useSession } from '@/lib/session'

const TYPES = ['epicerie', 'superette', 'boutique', 'quincaillerie', 'grossiste', 'distributeur'] as const

export function OnboardingPage() {
  const { t } = useI18n()
  const { business, reload, setBusiness } = useSession()
  const navigate = useNavigate()
  const toast = useToast()
  const queryClient = useQueryClient()
  const [step, setStep] = useState(1)
  const [type, setType] = useState(business?.business_type ?? 'epicerie')
  const [name, setName] = useState(business?.name ?? '')
  const [city, setCity] = useState(business?.city ?? '')
  const [productName, setProductName] = useState('')
  const [productPrice, setProductPrice] = useState('')
  const [productStock, setProductStock] = useState('10')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const finish = async () => {
    setBusy(true)
    try {
      await queryClient.invalidateQueries()
      if (business) {
        try {
          window.localStorage.setItem(`managie.onboarded.${business.id}`, '1')
        } catch {
          // ignore
        }
      }
      void navigate({ to: '/pos' })
    } finally {
      setBusy(false)
    }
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
      const updated = unwrap(await api.PATCH('/v1/businesses/current', { body: { name: trimmed, business_type: type, city: city.trim() || null } }))
      setBusiness(updated)
      await reload()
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
    setBusy(true)
    try {
      unwrap(
        await api.POST('/v1/products', {
          body: {
            name: trimmed,
            sku: '',
            barcodes: [],
            unit: 'piece',
            purchase_price: Math.round(price * 0.8),
            sell_price: price,
            tax_rate_id: 'tva20',
            min_stock_milli: 0,
            reorder_qty_milli: 0,
            active: true,
            stock_milli: Number.isNaN(stock) ? 0 : stock,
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
      </div>

      {step === 1 ? (
        <Card className="stack-lg">
          <div>
            <p className="overline">{t('onboarding.overline')}</p>
            <h1 className="page-title">{t('onboarding.step1Title')}</h1>
            <p className="page-desc">{t('onboarding.step1Desc')}</p>
          </div>
          {error ? <p className="field-message field-message-error">{error}</p> : null}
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
          {error ? <p className="field-message field-message-error">{error}</p> : null}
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
            <Button variant="ghost" onClick={() => setStep(3)}>
              {t('onboarding.skipProduct')}
            </Button>
            <Button onClick={() => void saveProduct()} loading={busy} icon={<ArrowRight className="icon" aria-hidden="true" />}>
              {t('onboarding.addProduct')}
            </Button>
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
                <Button variant="secondary" onClick={() => void finish()} loading={busy}>
                  {t('onboarding.finish')}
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
