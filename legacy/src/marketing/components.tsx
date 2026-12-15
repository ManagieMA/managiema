import {
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type FormEvent,
  type ReactNode,
} from 'react'
import {
  appHref,
  featuredPlan,
  formatMoney,
  formatNumber,
  href,
  locales,
  planIds,
  planPrices,
  sampleContacts,
  sampleInvoices,
  sampleSales,
  sampleStock,
  sampleStockValue,
  toolIcons,
  tools,
  type Locale,
  type PlanId,
  type ToolSlug,
} from './content'
import { useApp } from './context'
import type { FaqItem, Step } from './i18n'
import { Icon } from './icons'
import { BrandLockup, BrandMark, BrandTile } from './Logo'

/* ------------------------------------------------------------------ */
/* Primitives                                                          */
/* ------------------------------------------------------------------ */

export function Reveal({
  children,
  delay = 0,
  className,
}: {
  children: ReactNode
  delay?: number
  className?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (typeof IntersectionObserver === 'undefined') {
      el.classList.add('is-in')
      return
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-in')
            io.unobserve(entry.target)
          }
        }
      },
      { threshold: 0.08, rootMargin: '0px 0px -5% 0px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])
  return (
    <div
      ref={ref}
      className={`reveal${className ? ` ${className}` : ''}`}
      style={delay ? { transitionDelay: `${delay}ms` } : undefined}
    >
      {children}
    </div>
  )
}

export function Badge({ children }: { children: ReactNode }) {
  return <span className="badge">{children}</span>
}

/** Link button. Internal routes go through the client router. */
export function Cta({
  to,
  variant = 'primary',
  size = 'md',
  arrow = false,
  children,
  native = false,
}: {
  to: string
  variant?: 'primary' | 'secondary' | 'light' | 'ghost-light'
  size?: 'sm' | 'md' | 'lg'
  arrow?: boolean
  children: ReactNode
  /** True for full page loads such as the dashboard. */
  native?: boolean
}) {
  return (
    <a
      className={`btn btn-${variant} btn-${size}`}
      href={to}
      data-native={native ? 'true' : undefined}
    >
      <span>{children}</span>
      {arrow ? <Icon name="arrow-right" size={18} className="btn-arrow" /> : null}
    </a>
  )
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  children,
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary'
  size?: 'sm' | 'md' | 'lg'
  loading?: boolean
}) {
  return (
    <button
      type="submit"
      className={`btn btn-${variant} btn-${size}${className ? ` ${className}` : ''}`}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <Icon name="loader" size={18} className="btn-spin" /> : null}
      <span>{loading ? null : children}</span>
    </button>
  )
}

export function SectionHead({
  overline,
  title,
  lead,
  align = 'start',
}: {
  overline: string
  title: string
  lead?: string
  align?: 'start' | 'center'
}) {
  return (
    <Reveal className={`section-head${align === 'center' ? ' center' : ''}`}>
      <Badge>{overline}</Badge>
      <h2>{title}</h2>
      {lead ? <p className="section-lead">{lead}</p> : null}
    </Reveal>
  )
}

export function PageHero({
  overline,
  title,
  lead,
  children,
}: {
  overline: string
  title: string
  lead?: string
  children?: ReactNode
}) {
  return (
    <section className="page-hero">
      <div className="container">
        <Reveal className="page-hero-inner">
          <Badge>{overline}</Badge>
          <h1>{title}</h1>
          {lead ? <p className="lead">{lead}</p> : null}
          {children ? <div className="page-hero-extra">{children}</div> : null}
        </Reveal>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* Accordion                                                           */
/* ------------------------------------------------------------------ */

export function Accordion({ items }: { items: FaqItem[] }) {
  const baseId = useId()
  const [open, setOpen] = useState<number | null>(null)
  return (
    <div className="acc-list">
      {items.map((item, index) => {
        const isOpen = open === index
        const buttonId = `${baseId}-q${index}`
        const panelId = `${baseId}-a${index}`
        return (
          <div className={`acc-item${isOpen ? ' is-open' : ''}`} key={item.q}>
            <h3 className="acc-heading">
              <button
                type="button"
                id={buttonId}
                className="acc-trigger"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => setOpen(isOpen ? null : index)}
              >
                <span>{item.q}</span>
                <span className="acc-icon" aria-hidden="true">
                  <Icon name={isOpen ? 'minus' : 'plus'} size={18} />
                </span>
              </button>
            </h3>
            <div
              id={panelId}
              role="region"
              aria-labelledby={buttonId}
              className="acc-panel"
              inert={!isOpen}
            >
              <div className="acc-panel-inner">
                <p>{item.a}</p>
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Product mockups (HTML/CSS, sample data)                             */
/* ------------------------------------------------------------------ */

function unitOf(perMonth: string): string {
  return perMonth.split('/')[0].trim()
}

export function DashboardMockup() {
  const { t, locale } = useApp()
  const m = t.home.mockup
  const label = `${t.common.sampleData} — ${m.title}`
  return (
    <div className="mock" role="img" aria-label={label}>
      <div className="mock-side" aria-hidden="true">
        <BrandTile />
        <div className="mock-side-nav">
          {m.sidebar.map((item, i) => (
            <span className={i === 0 ? 'is-active' : undefined} key={item}>
              {item}
            </span>
          ))}
        </div>
      </div>
      <div className="mock-main" aria-hidden="true">
        <div className="mock-top">
          <strong>{m.title}</strong>
          <span className="mock-tag">{t.common.sampleData}</span>
        </div>
        <div className="mock-kpis">
          <div className="mock-kpi">
            <span>{m.stockValue}</span>
            <strong>
              {formatMoney(sampleStockValue, locale)} {unitOf(t.billing.perMonth)}
            </strong>
          </div>
          <div className="mock-kpi">
            <span>{m.salesToday}</span>
            <strong>24</strong>
          </div>
          <div className="mock-kpi mock-kpi-warn">
            <span>{m.alerts}</span>
            <strong>{formatNumber(4, locale)}</strong>
            <em>{m.alertsHint}</em>
          </div>
        </div>
        <div className="mock-card">
          <span className="mock-card-title">{m.tableTitle}</span>
          <table className="mock-table">
            <thead>
              <tr>
                <th>{m.colItem}</th>
                <th>{m.colQty}</th>
                <th>{m.colMin}</th>
                <th>{m.colStatus}</th>
              </tr>
            </thead>
            <tbody>
              {sampleStock.map((row) => (
                <tr key={row.name}>
                  <td>{row.name}</td>
                  <td className="num">{formatNumber(row.qty, locale)}</td>
                  <td className="num">{formatNumber(row.min, locale)}</td>
                  <td>
                    <span className="pill pill-warn">{m.statusLow}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mock-card">
          <span className="mock-card-title">{m.chartTitle}</span>
          <div className="bars">
            {sampleSales.map((row) => (
              <div className="bar-row" key={row.name}>
                <span>{row.name}</span>
                <i>
                  <u style={{ width: `${row.pct}%` }} />
                </i>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

export function ToolVisual({ slug }: { slug: ToolSlug }) {
  const { t, locale } = useApp()
  const m = t.home.mockup
  const name = t.toolPages[slug].name
  return (
    <div className="tool-visual" role="img" aria-label={`${t.common.sampleData} — ${name}`}>
      <div className="tv-top">
        <strong>{name}</strong>
        <span className="mock-tag">{t.common.sampleData}</span>
      </div>
      {slug === 'stock' ? (
        <div className="tv-card">
          <span className="mock-card-title">{m.tableTitle}</span>
          <div className="tv-rows">
            {sampleStock.map((row) => (
              <div className="tv-row" key={row.name}>
                <b>{row.name}</b>
                <span className="num">
                  {formatNumber(row.qty, locale)} / {formatNumber(row.min, locale)}
                </span>
                <span className="pill pill-warn">{m.statusLow}</span>
              </div>
            ))}
          </div>
        </div>
      ) : null}
      {slug === 'sales' ? (
        <div className="tv-card">
          <span className="mock-card-title">{m.invoicesTitle}</span>
          <div className="tv-rows">
            {sampleInvoices.map((row) => (
              <div className="tv-row" key={row.id}>
                <b>
                  #{row.id} · {row.name}
                </b>
                <span className="num">
                  {formatMoney(row.total, locale)} {unitOf(t.billing.perMonth)}
                </span>
                <span className={`pill pill-${row.status}`}>{m.invoices[row.status]}</span>
              </div>
            ))}
          </div>
        </div>
      ) : null}
      {slug === 'customers' ? (
        <div className="tv-card">
          <span className="mock-card-title">{m.contactsTitle}</span>
          <div className="tv-rows">
            {sampleContacts.map((row) => (
              <div className="tv-row" key={row.name}>
                <b>{row.name}</b>
                <span>{row.city}</span>
                <span className={`pill pill-${row.kind === 'client' ? 'info' : 'neutral'}`}>
                  {m.contacts[row.kind]}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : null}
      {slug === 'reports' ? (
        <>
          <div className="tv-kpis">
            <div className="mock-kpi">
              <span>{m.stockValue}</span>
              <strong>
                {formatMoney(sampleStockValue, locale)} {unitOf(t.billing.perMonth)}
              </strong>
            </div>
            <div className="mock-kpi mock-kpi-warn">
              <span>{m.alerts}</span>
              <strong>{formatNumber(4, locale)}</strong>
              <em>{m.alertsHint}</em>
            </div>
          </div>
          <div className="tv-card">
            <span className="mock-card-title">{m.chartTitle}</span>
            <div className="bars">
              {sampleSales.map((row) => (
                <div className="bar-row" key={row.name}>
                  <span>{row.name}</span>
                  <i>
                    <u style={{ width: `${row.pct}%` }} />
                  </i>
                </div>
              ))}
            </div>
          </div>
        </>
      ) : null}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Tool cards / bento                                                  */
/* ------------------------------------------------------------------ */

export function ToolCard({
  slug,
  wide = false,
  delay = 0,
}: {
  slug: ToolSlug
  wide?: boolean
  delay?: number
}) {
  const { t, locale } = useApp()
  const copy = t.toolPages[slug]
  return (
    <Reveal delay={delay} className={`bento-cell${wide ? ' wide' : ''}`}>
      <article className={`tool-card${wide ? ' wide' : ''}`}>
        <span className="icon-tile">
          <Icon name={toolIcons[slug]} size={24} />
        </span>
        <h3>{copy.name}</h3>
        <p>{copy.tagline}</p>
        {wide ? (
          <div className="tool-card-visual">
            <ToolVisual slug={slug} />
          </div>
        ) : null}
        <a className="text-link" href={href(locale, `/tools/${slug}`)}>
          <span>{t.common.learnMore}</span>
          <Icon name="arrow-right" size={16} className="arrow-dir" />
          <span className="sr-only"> — {copy.name}</span>
        </a>
      </article>
    </Reveal>
  )
}

export function ToolsBento() {
  const { t } = useApp()
  const wide: Record<ToolSlug, boolean> = {
    stock: true,
    sales: false,
    customers: false,
    reports: true,
  }
  return (
    <section className="section" id="tools">
      <div className="container">
        <SectionHead overline={t.home.toolsOverline} title={t.home.toolsTitle} lead={t.home.toolsLead} />
        <div className="bento">
          {tools.map((slug, i) => (
            <ToolCard key={slug} slug={slug} wide={wide[slug]} delay={i * 60} />
          ))}
        </div>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* Steps illustration (arch motif)                                     */
/* ------------------------------------------------------------------ */

export function StepArt({ n }: { n: 0 | 1 | 2 }) {
  return (
    <svg
      className="step-art"
      viewBox="0 0 180 120"
      width="180"
      height="120"
      aria-hidden="true"
      focusable="false"
      fill="none"
    >
      <path d="M18 112V62a34 34 0 0 1 68 0v50H18Z" fill="var(--blue-50)" />
      <path d="M94 112V62a34 34 0 0 1 68 0v50H94Z" fill="var(--blue-100)" />
      {n === 0 ? (
        <>
          <path d="M36 112V72a16 16 0 0 1 32 0v40H36Z" fill="var(--blue-500)" />
          <path d="M112 112V72a16 16 0 0 1 32 0v40h-32Z" fill="var(--white)" stroke="var(--blue-500)" strokeWidth="2.5" />
          <path d="M128 78v16M120 86h16" stroke="var(--blue-500)" strokeWidth="2.5" strokeLinecap="round" />
        </>
      ) : null}
      {n === 1 ? (
        <>
          <rect x="40" y="62" width="64" height="14" rx="7" fill="var(--blue-500)" />
          <rect x="40" y="82" width="44" height="10" rx="5" fill="var(--blue-300)" />
          <rect x="40" y="97" width="52" height="10" rx="5" fill="var(--blue-200)" />
          <circle cx="134" cy="74" r="14" fill="var(--white)" stroke="var(--blue-500)" strokeWidth="2.5" />
          <path d="m128 74 4 4 8-8" stroke="var(--blue-500)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="112" y="94" width="44" height="10" rx="5" fill="var(--blue-300)" />
        </>
      ) : null}
      {n === 2 ? (
        <>
          <rect x="40" y="86" width="12" height="24" rx="6" fill="var(--blue-200)" />
          <rect x="60" y="72" width="12" height="38" rx="6" fill="var(--blue-300)" />
          <rect x="80" y="56" width="12" height="54" rx="6" fill="var(--blue-500)" />
          <rect x="114" y="88" width="42" height="10" rx="5" fill="var(--blue-200)" />
          <rect x="114" y="102" width="28" height="8" rx="4" fill="var(--blue-100)" />
        </>
      ) : null}
    </svg>
  )
}

export function StepsGrid({ steps }: { steps: Step[] }) {
  const nums = ['01', '02', '03']
  return (
    <ol className="steps">
      {steps.map((step, i) => (
        <li className="step" key={step.title}>
          <Reveal delay={i * 60}>
            <div className="step-top">
              <StepArt n={i as 0 | 1 | 2} />
              <span className="step-num" dir="ltr">
                {nums[i]}
              </span>
            </div>
            <h3>{step.title}</h3>
            <p>{step.text}</p>
          </Reveal>
        </li>
      ))}
    </ol>
  )
}

/* ------------------------------------------------------------------ */
/* Pricing                                                             */
/* ------------------------------------------------------------------ */

export function PlanCards() {
  const { t, locale } = useApp()
  const [period, setPeriod] = useState<'monthly' | 'annual'>('monthly')
  const unit = unitOf(t.billing.perMonth)
  return (
    <div className="plans-wrap">
      <div className="billing-toggle" role="group" aria-label={`${t.billing.monthly} / ${t.billing.annual}`}>
        <button
          type="button"
          className={period === 'monthly' ? 'is-active' : undefined}
          aria-pressed={period === 'monthly'}
          onClick={() => setPeriod('monthly')}
        >
          {t.billing.monthly}
        </button>
        <button
          type="button"
          className={period === 'annual' ? 'is-active' : undefined}
          aria-pressed={period === 'annual'}
          onClick={() => setPeriod('annual')}
        >
          {t.billing.annual}
        </button>
      </div>
      <div className="plans">
        {planIds.map((id: PlanId, i) => {
          const plan = t.plans.items[id]
          const featured = id === featuredPlan
          return (
            <Reveal key={id} delay={i * 60} className="plan-cell">
              <article className={`plan${featured ? ' featured' : ''}`}>
                <div className="plan-head">
                  <h3>{plan.name}</h3>
                  {featured ? <span className="plan-tag">{t.plans.featuredBadge}</span> : null}
                </div>
                <p className="plan-price">
                  {period === 'monthly' ? (
                    <>
                      <strong className="num">{formatMoney(planPrices[id], locale)}</strong>
                      <span>
                        {unit} / {t.billing.perMonth.split('/')[1]?.trim()}
                      </span>
                    </>
                  ) : (
                    <span className="plan-annual">{t.billing.annualPlaceholder}</span>
                  )}
                </p>
                <p className="plan-text">{plan.text}</p>
                <ul className="plan-features">
                  {plan.features.map((feature) => (
                    <li key={feature}>
                      <Icon name="check" size={16} />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>
                <Cta
                  to={appHref}
                  native
                  variant={featured ? 'primary' : 'secondary'}
                  size="md"
                >
                  {plan.cta}
                </Cta>
              </article>
            </Reveal>
          )
        })}
      </div>
      <p className="billing-note">{t.billing.note}</p>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Final CTA band                                                      */
/* ------------------------------------------------------------------ */

export function FinalCta({
  title,
  text,
  button,
  contact,
}: {
  title: string
  text: string
  button: string
  contact?: string
}) {
  const { t } = useApp()
  return (
    <section className="cta-band">
      <svg className="cta-arch" viewBox="0 0 520 420" aria-hidden="true" focusable="false" fill="none">
        <path
          d="M20 420V180a240 240 0 0 1 480 0v240"
          stroke="rgba(255,255,255,.22)"
          strokeWidth="2"
        />
        <path
          d="M90 420V200a170 170 0 0 1 340 0v220"
          stroke="rgba(255,255,255,.12)"
          strokeWidth="2"
        />
      </svg>
      <div className="container cta-band-inner">
        <Reveal>
          <h2>{title}</h2>
          <p>{text}</p>
          <div className="cta-band-actions">
            <Cta to={appHref} native variant="light" size="lg" arrow>
              {button}
            </Cta>
          </div>
          {contact ? (
            <p className="cta-band-contact">
              {contact}{' '}
              <a href={`mailto:${t.common.email}`}>{t.common.email}</a>
            </p>
          ) : null}
        </Reveal>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* Header / Footer                                                     */
/* ------------------------------------------------------------------ */

function LangSwitch({ variant = 'header' }: { variant?: 'header' | 'sheet' | 'footer' }) {
  const { t, locale, rest } = useApp()
  return (
    <div className={`lang lang-${variant}`} role="group" aria-label={t.nav.language}>
      {locales.map((code: Locale) => (
        <a
          key={code}
          href={href(code, rest || '/')}
          lang={code}
          hrefLang={code}
          aria-current={code === locale ? 'true' : undefined}
        >
          {code.toUpperCase()}
        </a>
      ))}
    </div>
  )
}

export function Header() {
  const { t, locale, rest, path } = useApp()
  const [scrolled, setScrolled] = useState(false)
  const [open, setOpen] = useState(false)
  const panelRef = useRef<HTMLDivElement>(null)
  const menuButtonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    setOpen(false)
  }, [path])

  useEffect(() => {
    if (!open) return
    const panel = panelRef.current
    if (!panel) return
    const previous = document.activeElement as HTMLElement | null
    const getItems = () =>
      Array.from(
        panel.querySelectorAll<HTMLElement>('a[href], button:not([disabled])'),
      ).filter((el) => el.offsetParent !== null)
    getItems()[0]?.focus()
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        return
      }
      if (event.key !== 'Tab') return
      const items = getItems()
      if (!items.length) return
      const first = items[0]
      const last = items[items.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
      ;(previous ?? menuButtonRef.current)?.focus()
    }
  }, [open])

  const links = [
    { label: t.nav.tools, to: href(locale, '/tools'), key: 'tools' },
    { label: t.nav.pricing, to: href(locale, '/pricing'), key: 'pricing' },
    { label: t.nav.about, to: href(locale, '/about'), key: 'about' },
    { label: t.nav.contact, to: href(locale, '/contact'), key: 'contact' },
  ]

  return (
    <header className={`site-header${scrolled ? ' is-scrolled' : ''}`}>
      <div className="container header-inner">
        <a className="brand-link" href={href(locale)} aria-label={`managie.ma — ${t.nav.home}`}>
          <BrandLockup />
        </a>
        <nav className="header-nav" aria-label={t.nav.main}>
          {links.map((link) => (
            <a
              key={link.key}
              href={link.to}
              aria-current={rest.startsWith(`/${link.key}`) ? 'page' : undefined}
            >
              {link.label}
            </a>
          ))}
        </nav>
        <div className="header-actions">
          <LangSwitch />
          <a className="btn btn-primary btn-sm header-cta" href={appHref} data-native="true">
            <span>{t.nav.demo}</span>
          </a>
          <button
            ref={menuButtonRef}
            type="button"
            className="menu-button"
            aria-label={t.nav.openMenu}
            aria-expanded={open}
            aria-controls="mobile-menu"
            onClick={() => setOpen(true)}
          >
            <Icon name="menu" size={24} />
          </button>
        </div>
      </div>
      {open ? (
        <div
          id="mobile-menu"
          className="menu-sheet"
          role="dialog"
          aria-modal="true"
          aria-label={t.nav.mobile}
          ref={panelRef}
        >
          <div className="menu-sheet-top">
            <span className="brand-link">
              <BrandLockup />
            </span>
            <button
              type="button"
              className="menu-button"
              aria-label={t.nav.closeMenu}
              onClick={() => setOpen(false)}
            >
              <Icon name="close" size={26} />
            </button>
          </div>
          <nav className="menu-links" aria-label={t.nav.mobile}>
            {links.map((link) => (
              <a key={link.key} href={link.to} onClick={() => setOpen(false)}>
                <span>{link.label}</span>
                <Icon name="arrow-right" size={22} className="arrow-dir" />
              </a>
            ))}
          </nav>
          <div className="menu-foot">
            <LangSwitch variant="sheet" />
            <a
              className="btn btn-primary btn-lg"
              href={appHref}
              data-native="true"
              onClick={() => setOpen(false)}
            >
              <span>{t.nav.demo}</span>
            </a>
          </div>
        </div>
      ) : null}
    </header>
  )
}

export function Footer() {
  const { t, locale } = useApp()
  const year = new Date().getFullYear()
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="footer-top">
          <div className="footer-brand">
            <a className="brand-link brand-link-dark" href={href(locale)} aria-label={`managie.ma — ${t.nav.home}`}>
              <BrandLockup variant="dark" />
            </a>
            <p>{t.footer.desc}</p>
          </div>
          <div className="footer-cols">
            <div className="footer-col">
              <h2>{t.footer.productTitle}</h2>
              <a href={href(locale, '/tools')}>{t.nav.tools}</a>
              <a href={href(locale, '/#how')}>{t.footer.how}</a>
              <a href={href(locale, '/pricing')}>{t.nav.pricing}</a>
              <a href={appHref} data-native="true">
                {t.footer.demo}
              </a>
            </div>
            <div className="footer-col">
              <h2>{t.footer.companyTitle}</h2>
              <a href={href(locale, '/about')}>{t.nav.about}</a>
              <a href={href(locale, '/contact')}>{t.nav.contact}</a>
              <span>{t.footer.location}</span>
            </div>
            <div className="footer-col">
              <h2>{t.footer.legalTitle}</h2>
              <a href={href(locale, '/legal/privacy')}>{t.footer.privacy}</a>
              <a href={href(locale, '/legal/terms')}>{t.footer.terms}</a>
            </div>
            <div className="footer-col">
              <h2>{t.footer.contactTitle}</h2>
              <a href={`mailto:${t.common.email}`}>{t.common.email}</a>
              <span className="footer-placeholder">{t.common.whatsapp}</span>
              <span className="footer-placeholder" aria-label={t.footer.socialLabel}>
                {t.footer.social.join(' · ')}
              </span>
            </div>
          </div>
        </div>
        <div className="footer-bottom">
          <span>{t.footer.copyright.replace('{year}', String(year))}</span>
          <div className="footer-lang">
            <span>{t.footer.language}</span>
            <LangSwitch variant="footer" />
          </div>
        </div>
      </div>
    </footer>
  )
}

/* ------------------------------------------------------------------ */
/* Contact form                                                        */
/* ------------------------------------------------------------------ */

type FormErrors = { name?: string; email?: string; message?: string }

export function ContactForm() {
  const { t } = useApp()
  const m = t.contact
  const [values, setValues] = useState({ name: '', email: '', message: '' })
  const [errors, setErrors] = useState<FormErrors>({})
  const [status, setStatus] = useState<'idle' | 'sent' | 'error'>('idle')
  const [submitting, setSubmitting] = useState(false)
  const ids = { name: useId(), email: useId(), message: useId(), status: useId() }

  function validate(v: { name: string; email: string; message: string }): FormErrors {
    const next: FormErrors = {}
    if (!v.name.trim()) next.name = t.common.required
    if (!v.email.trim()) next.email = t.common.required
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) next.email = t.common.invalidEmail
    if (!v.message.trim()) next.message = t.common.required
    return next
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next = validate(values)
    setErrors(next)
    if (Object.keys(next).length) {
      setStatus('error')
      return
    }
    setSubmitting(true)
    setStatus('sent')
    const body = `${t.contact.mailIntro}: ${values.name.trim()}\r\nEmail: ${values.email.trim()}\r\n\r\n${values.message.trim()}`
    const mailto = `mailto:${t.common.email}?subject=${encodeURIComponent(t.contact.mailSubject)}&body=${encodeURIComponent(body)}`
    window.setTimeout(() => {
      setSubmitting(false)
      window.location.href = mailto
    }, 350)
  }

  function fieldError(field: keyof FormErrors) {
    const message = errors[field]
    if (!message) return null
    return (
      <p className="field-error" id={`${ids[field]}-error`}>
        <Icon name="alert" size={16} />
        <span>{message}</span>
      </p>
    )
  }

  return (
    <form className="contact-form" noValidate onSubmit={onSubmit} aria-label={m.formTitle}>
      <h2>{m.formTitle}</h2>
      <div className="field">
        <label htmlFor={ids.name}>
          {m.name} <span aria-hidden="true">*</span>
        </label>
        <input
          id={ids.name}
          name="name"
          type="text"
          autoComplete="name"
          placeholder={m.namePlaceholder}
          value={values.name}
          aria-required="true"
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={errors.name ? `${ids.name}-error` : undefined}
          onChange={(e) => setValues({ ...values, name: e.target.value })}
        />
        {fieldError('name')}
      </div>
      <div className="field">
        <label htmlFor={ids.email}>
          {m.email} <span aria-hidden="true">*</span>
        </label>
        <input
          id={ids.email}
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          placeholder={m.emailPlaceholder}
          value={values.email}
          aria-required="true"
          aria-invalid={errors.email ? true : undefined}
          aria-describedby={errors.email ? `${ids.email}-error` : undefined}
          onChange={(e) => setValues({ ...values, email: e.target.value })}
        />
        {fieldError('email')}
      </div>
      <div className="field">
        <label htmlFor={ids.message}>
          {m.message} <span aria-hidden="true">*</span>
        </label>
        <textarea
          id={ids.message}
          name="message"
          rows={6}
          placeholder={m.messagePlaceholder}
          value={values.message}
          aria-required="true"
          aria-invalid={errors.message ? true : undefined}
          aria-describedby={errors.message ? `${ids.message}-error` : undefined}
          onChange={(e) => setValues({ ...values, message: e.target.value })}
        />
        {fieldError('message')}
      </div>
      <p className="form-note">{m.privacyNote}</p>
      <div className="form-actions">
        <Button loading={submitting} disabled={submitting}>
          {submitting ? m.submitting : m.submit}
        </Button>
      </div>
      <div className="form-status" id={ids.status} aria-live="polite">
        {status === 'sent' ? <p className="form-ok">{t.common.formSent}</p> : null}
        {status === 'error' ? (
          <p className="form-fail">
            <Icon name="alert" size={16} />
            <span>{t.common.formError}</span>
          </p>
        ) : null}
      </div>
    </form>
  )
}

