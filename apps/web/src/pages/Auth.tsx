import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useRouterState } from '@tanstack/react-router'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { CheckCircle2, Languages } from 'lucide-react'
import { Button, Field, InlineAlert, Input, Select } from '@managie/ui-web'
import type { Locale } from '@managie/i18n'
import { useTheme } from '@/lib/theme'
import { useI18n } from '@/lib/i18n'
import { useSession } from '@/lib/session'
import { errorMessage } from '@/lib/format'
import { isDemoSearch } from '@/lib/demo'

const BUSINESS_TYPES = ['epicerie', 'superette', 'boutique', 'quincaillerie', 'grossiste', 'distributeur'] as const

function businessTypeLabel(t: ReturnType<typeof useI18n>['t'], type: string): string {
  switch (type) {
    case 'epicerie':
      return t('onboarding.grocery')
    case 'superette':
      return t('onboarding.superette')
    case 'boutique':
      return t('onboarding.boutique')
    case 'quincaillerie':
      return t('onboarding.hardware')
    case 'grossiste':
      return t('onboarding.wholesaler')
    case 'distributeur':
      return t('onboarding.distributor')
    default:
      return type
  }
}

function BrandLogo() {
  const { resolved } = useTheme()
  return (
    <img
      className="brand-logo"
      src={resolved === 'dark' ? '/brand/managie-horizontal-color-dark.svg' : '/brand/managie-horizontal-color-light.svg'}
      alt="managie.ma"
      width="164"
      height="28"
    />
  )
}

function AuthAside() {
  const { t } = useI18n()
  const points = [t('auth.brandPoint1'), t('auth.brandPoint2'), t('auth.brandPoint3')]
  return (
    <aside className="auth-aside">
      <div className="brand-lockup">
        <img className="brand-logo" src="/brand/managie-horizontal-color-dark.svg" alt="managie.ma" width="198" height="34" />
      </div>
      <div>
        <h2>{t('auth.brandHeadline')}</h2>
        <ul className="auth-points">
          {points.map((point) => (
            <li key={point}>
              <CheckCircle2 className="icon" aria-hidden="true" />
              {point}
            </li>
          ))}
        </ul>
      </div>
      <p className="small">© {new Date().getFullYear()} managie.ma</p>
      <div className="auth-arch" aria-hidden="true" />
    </aside>
  )
}

function AuthTopBar() {
  const { locale, setLocale, t } = useI18n()
  const next: Locale = locale === 'fr' ? 'ar' : locale === 'ar' ? 'en' : 'fr'
  return (
    <div className="auth-locale">
      <Button variant="secondary" size="sm" icon={<Languages className="icon" aria-hidden="true" />} onClick={() => setLocale(next)} aria-label={t('shell.language')}>
        {locale.toUpperCase()}
      </Button>
    </div>
  )
}

export function LoginPage() {
  const { t } = useI18n()
  const { login, demoLogin } = useSession()
  const navigate = useNavigate()
  const searchStr = useRouterState({ select: (state) => state.location.searchStr })
  const demoRequested = isDemoSearch(searchStr)
  const autoDemoAttempted = useRef(false)
  const [error, setError] = useState<string | null>(null)
  const [demoBusy, setDemoBusy] = useState(false)

  const schema = useMemo(
    () =>
      z.object({
        email: z.string().min(1, t('auth.required')),
        password: z.string().min(1, t('auth.required')),
      }),
    [t],
  )
  type Values = z.infer<typeof schema>

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { email: '', password: '' } })

  const onSubmit = handleSubmit(async (values) => {
    setError(null)
    try {
      await login(values.email.trim(), values.password)
      void navigate({ to: '/home' })
    } catch (err) {
      setError(errorMessage(t, err))
    }
  })

  const onDemo = useCallback(async () => {
    setDemoBusy(true)
    setError(null)
    try {
      await demoLogin()
      try {
        window.sessionStorage.setItem('managie.demoBannerDismissed', '0')
      } catch {
        // ignore
      }
      void navigate({ to: '/home', search: {}, replace: true })
    } catch (err) {
      setError(errorMessage(t, err))
    } finally {
      setDemoBusy(false)
    }
  }, [demoLogin, navigate, t])

  useEffect(() => {
    if (!demoRequested || autoDemoAttempted.current) return
    autoDemoAttempted.current = true
    void onDemo()
  }, [demoRequested, onDemo])

  return (
    <div className="auth-layout">
      <AuthAside />
      <div className="auth-main">
        <AuthTopBar />
        <div className="auth-mobile-brand">
          <BrandLogo />
        </div>
        <div className="auth-card">
          <div className="auth-tabs" role="tablist">
            <button type="button" role="tab" aria-selected="true">
              {t('shell.signIn')}
            </button>
            <Link to="/register" className="btn btn-ghost btn-sm" role="tab" aria-selected="false" style={{ textDecoration: 'none' }}>
              {t('auth.createAccount')}
            </Link>
          </div>
          <div>
            <h1>{t('auth.signInTitle')}</h1>
            <p className="text-2" style={{ marginTop: 6 }}>
              {t('auth.signInSubtitle')}
            </p>
          </div>
          {error ? <InlineAlert tone="danger">{error}</InlineAlert> : null}
          <form className="stack" onSubmit={onSubmit} noValidate>
            <Field label={t('auth.email')} htmlFor="login-email" error={errors.email?.message} required>
              <Input id="login-email" type="email" autoComplete="email" autoFocus {...register('email')} />
            </Field>
            <Field label={t('auth.password')} htmlFor="login-password" error={errors.password?.message} required>
              <Input id="login-password" type="password" autoComplete="current-password" {...register('password')} />
            </Field>
            <Button type="submit" size="lg" fullWidth loading={isSubmitting}>
              {t('auth.submit')}
            </Button>
          </form>
          <div className="row" style={{ gap: 12 }}>
            <hr className="divider grow" />
            <span className="small muted">{t('auth.or')}</span>
            <hr className="divider grow" />
          </div>
          <Button variant="secondary" size="lg" fullWidth loading={demoBusy} onClick={() => void onDemo()}>
            {t('auth.demo')}
          </Button>
          <p className="small muted">{t('auth.demoHint')}</p>
          <p className="small text-2">
            <Link to="/register">{t('auth.noAccount')}</Link> {t('auth.createAccount')}
          </p>
        </div>
      </div>
    </div>
  )
}

export function RegisterPage() {
  const { t } = useI18n()
  const { register: registerUser } = useSession()
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)

  const schema = useMemo(
    () =>
      z.object({
        name: z.string().trim().min(1, t('auth.required')),
        businessName: z.string().trim().min(1, t('auth.required')),
        businessType: z.string().min(1, t('auth.required')),
        email: z.string().trim().min(1, t('auth.required')).email(t('auth.required')),
        password: z.string().min(10, t('auth.passwordHint')),
      }),
    [t],
  )
  type Values = z.infer<typeof schema>

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', businessName: '', businessType: 'epicerie', email: '', password: '' },
  })

  const onSubmit = handleSubmit(async (values) => {
    setError(null)
    try {
      await registerUser({
        email: values.email.trim(),
        password: values.password,
        name: values.name.trim(),
        businessName: values.businessName.trim(),
        businessType: values.businessType,
      })
      void navigate({ to: '/onboarding' })
    } catch (err) {
      setError(errorMessage(t, err))
    }
  })

  return (
    <div className="auth-layout">
      <AuthAside />
      <div className="auth-main">
        <AuthTopBar />
        <div className="auth-mobile-brand">
          <BrandLogo />
        </div>
        <div className="auth-card">
          <div className="auth-tabs" role="tablist">
            <Link to="/login" className="btn btn-ghost btn-sm" role="tab" aria-selected="false" style={{ textDecoration: 'none' }}>
              {t('shell.signIn')}
            </Link>
            <button type="button" role="tab" aria-selected="true">
              {t('auth.createAccount')}
            </button>
          </div>
          <div>
            <h1>{t('auth.registerTitle')}</h1>
            <p className="text-2" style={{ marginTop: 6 }}>
              {t('auth.registerSubtitle')}
            </p>
          </div>
          {error ? <InlineAlert tone="danger">{error}</InlineAlert> : null}
          <form className="stack" onSubmit={onSubmit} noValidate>
            <Field label={t('auth.name')} htmlFor="reg-name" error={errors.name?.message} required>
              <Input id="reg-name" autoComplete="name" autoFocus {...register('name')} />
            </Field>
            <Field label={t('auth.businessName')} htmlFor="reg-business" error={errors.businessName?.message} required>
              <Input id="reg-business" autoComplete="organization" {...register('businessName')} />
            </Field>
            <Field label={t('auth.businessType')} htmlFor="reg-type" required>
              <Select id="reg-type" {...register('businessType')}>
                {BUSINESS_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {businessTypeLabel(t, type)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('auth.email')} htmlFor="reg-email" error={errors.email?.message} required>
              <Input id="reg-email" type="email" autoComplete="email" {...register('email')} />
            </Field>
            <Field label={t('auth.password')} htmlFor="reg-password" hint={t('auth.passwordHint')} error={errors.password?.message} required>
              <Input id="reg-password" type="password" autoComplete="new-password" {...register('password')} />
            </Field>
            <Button type="submit" size="lg" fullWidth loading={isSubmitting}>
              {t('auth.registerSubmit')}
            </Button>
          </form>
          <p className="small text-2">
            <Link to="/login">{t('auth.haveAccount')}</Link> <button type="button" className="link-btn" onClick={() => void navigate({ to: '/login' })}>{t('auth.submit')}</button>
          </p>
        </div>
      </div>
    </div>
  )
}
