import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { Icon } from './icons'
import { Logo } from './Logo'
import { catLabel, languages, localeOf, makeT, whenLabel, type Lang, type T } from './i18n'
import { money, type Product } from './data'
import {
  defaultSettings,
  demoWorkspace,
  loadSettings,
  loadWorkspace,
  saveSettings,
  storageMode,
  supabase,
  type AppSettings,
  type Workspace,
} from './store'
import './style.css'

type PageId =
  | 'accueil'
  | 'rapports'
  | 'produits'
  | 'categories'
  | 'fournisseurs'
  | 'inventaire'
  | 'mouvements'
  | 'alertes'
  | 'ventes'
  | 'clients'
  | 'factures'
  | 'parametres'

type NavItem = { id: PageId; labelKey: string; icon: string }

const nav: { labelKey: string; items: NavItem[] }[] = [
  {
    labelKey: 'nav.group.general',
    items: [
      { id: 'accueil', labelKey: 'nav.accueil', icon: 'home' },
      { id: 'rapports', labelKey: 'nav.rapports', icon: 'chart' },
      { id: 'parametres', labelKey: 'nav.parametres', icon: 'gear' },
    ],
  },
  {
    labelKey: 'nav.group.catalog',
    items: [
      { id: 'produits', labelKey: 'nav.produits', icon: 'box' },
      { id: 'categories', labelKey: 'nav.categories', icon: 'tag' },
      { id: 'fournisseurs', labelKey: 'nav.fournisseurs', icon: 'truck' },
    ],
  },
  {
    labelKey: 'nav.group.stock',
    items: [
      { id: 'inventaire', labelKey: 'nav.inventaire', icon: 'layers' },
      { id: 'mouvements', labelKey: 'nav.mouvements', icon: 'swap' },
      { id: 'alertes', labelKey: 'nav.alertes', icon: 'alert' },
    ],
  },
  {
    labelKey: 'nav.group.sales',
    items: [
      { id: 'ventes', labelKey: 'nav.ventes', icon: 'cart' },
      { id: 'clients', labelKey: 'nav.clients', icon: 'users' },
      { id: 'factures', labelKey: 'nav.factures', icon: 'receipt' },
    ],
  },
]

function Badge({ tone, children }: { tone: 'ok' | 'warn' | 'danger' | 'muted'; children: ReactNode }) {
  return <span className={`badge ${tone}`}>{children}</span>
}

type Column<T> = { label: string; render: (row: T) => ReactNode; align?: 'right' }

function DataTable<T>({ columns, rows }: { columns: Column<T>[]; rows: T[] }) {
  return (
    <div className="card table-card">
      <table>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.label} className={column.align === 'right' ? 'right' : undefined}>
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              {columns.map((column) => (
                <td key={column.label} className={column.align === 'right' ? 'right' : undefined}>
                  {column.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function stockTone(product: { stock: number; min: number }) {
  return product.stock < product.min ? 'danger' : product.stock < product.min * 1.4 ? 'warn' : 'ok'
}

function stockLabel(t: T, product: { stock: number; min: number }) {
  return product.stock < product.min
    ? t('status.low')
    : product.stock < product.min * 1.4
      ? t('status.watch')
      : t('status.instock')
}

function CardHead({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="card-head">
      <h2>{title}</h2>
      {action}
    </div>
  )
}

function Home({
  go,
  t,
  lang,
  data,
  alerts,
}: {
  go: (page: PageId) => void
  t: T
  lang: Lang
  data: Workspace
  alerts: Product[]
}) {
  const { products, sales, movements, topSales } = data
  const stockAlerts = alerts
  const stockValue = products.reduce((sum, product) => sum + product.stock * product.price, 0)
  const units = products.reduce((sum, product) => sum + product.stock, 0)
  const today = sales.slice(0, 2).reduce((sum, sale) => sum + sale.total, 0)
  const max = topSales[0].qty

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{t('title.accueil')}</h1>
          <p>
            {new Date().toLocaleDateString(localeOf(lang), {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })}{' '}
            · {t('sub.accueil')}
          </p>
        </div>
        <div className="head-actions">
          <a className="btn ghost" href="/logo.svg" download="managie-logo.svg">
            <Icon name="download" size={16} />
            {t('home.logo')}
          </a>
          <button className="btn">
            <Icon name="plus" size={16} />
            {t('home.newProduct')}
          </button>
        </div>
      </div>

      <div className="kpis">
        <div className="card kpi">
          <span className="kpi-label">
            <Icon name="layers" size={15} /> {t('home.stockValue')}
          </span>
          <strong>{money(stockValue)}</strong>
          <span className="kpi-foot up">
            <Icon name="arrowUp" size={13} /> {t('home.week')}
          </span>
        </div>
        <div className="card kpi">
          <span className="kpi-label">
            <Icon name="box" size={15} /> {t('home.units')}
          </span>
          <strong>{new Intl.NumberFormat(localeOf(lang)).format(units)}</strong>
          <span className="kpi-foot">{t('home.refs', { n: products.length })}</span>
        </div>
        <div className="card kpi">
          <span className="kpi-label">
            <Icon name="alert" size={15} /> {t('home.alerts')}
          </span>
          <strong>{stockAlerts.length}</strong>
          <span className="kpi-foot down">{t('home.toRestock')}</span>
        </div>
        <div className="card kpi">
          <span className="kpi-label">
            <Icon name="cart" size={15} /> {t('home.todaySales')}
          </span>
          <strong>{money(today)}</strong>
          <span className="kpi-foot up">
            <Icon name="arrowUp" size={13} /> {t('home.salesCount')}
          </span>
        </div>
      </div>

      <div className="split">
        <section className="card">
          <CardHead
            title={t('home.alerts')}
            action={
              <button className="link" onClick={() => go('alertes')}>
                {t('home.viewAll')}
              </button>
            }
          />
          <ul className="alert-list">
            {stockAlerts.slice(0, 5).map((product) => (
              <li key={product.id}>
                <div className="alert-text">
                  <span className="strong">{product.name}</span>
                  <span className="muted">
                    {t('home.stockLine', { stock: product.stock, min: product.min })}
                  </span>
                </div>
                <div className="meter" aria-hidden="true">
                  <span
                    style={{ width: `${Math.min(100, (product.stock / product.min) * 100)}%` }}
                  />
                </div>
                <Badge tone="danger">{t('home.order')}</Badge>
              </li>
            ))}
          </ul>
        </section>

        <section className="card">
          <CardHead
            title={t('home.latestMoves')}
            action={
              <button className="link" onClick={() => go('mouvements')}>
                {t('home.viewAll')}
              </button>
            }
          />
          <ul className="moves">
            {movements.slice(0, 5).map((movement) => (
              <li key={movement.id}>
                <span className={`move-icon ${movement.type === 'Entrée' ? 'in' : 'out'}`}>
                  <Icon name={movement.type === 'Entrée' ? 'arrowDown' : 'arrowUp'} size={14} />
                </span>
                <div className="alert-text">
                  <span className="strong">{movement.product}</span>
                  <span className="muted">{whenLabel(t, movement.at)}</span>
                </div>
                <span className={movement.type === 'Entrée' ? 'qty in' : 'qty out'}>
                  {movement.type === 'Entrée' ? '+' : '−'}
                  {movement.qty}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className="split">
        <section className="card">
          <CardHead title={t('home.bestSellers')} action={<span className="muted small">{t('home.last7')}</span>} />
          <ul className="bars">
            {topSales.map((item) => (
              <li key={item.name}>
                <span className="bar-name">{item.name}</span>
                <span className="bar-track">
                  <span style={{ width: `${(item.qty / max) * 100}%` }} />
                </span>
                <span className="bar-value">{item.qty}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="card">
          <CardHead
            title={t('home.recentSales')}
            action={
              <button className="link" onClick={() => go('ventes')}>
                {t('home.viewAll')}
              </button>
            }
          />
          <ul className="moves">
            {sales.slice(0, 4).map((sale) => (
              <li key={sale.id}>
                <span className="ref">{sale.ref}</span>
                <div className="alert-text">
                  <span className="strong">{sale.client}</span>
                  <span className="muted">{whenLabel(t, sale.at)}</span>
                </div>
                <span className="strong">{money(sale.total)}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  )
}

function ListPage({ page, t, data, alerts }: { page: PageId; t: T; data: Workspace; alerts: Product[] }) {
  const { products, sales, movements, suppliers, clients, invoices, topSales } = data
  const stockAlerts = alerts
  if (page === 'produits' || page === 'inventaire') {
    const rows = page === 'inventaire' ? [...products].sort((a, b) => a.stock - b.stock) : products
    return (
      <DataTable
        rows={rows}
        columns={[
          {
            label: t('col.product'),
            render: (product) => (
              <div className="cell-main">
                <span className="strong">{product.name}</span>
                <span className="muted">{product.sku}</span>
              </div>
            ),
          },
          { label: t('col.category'), render: (product) => catLabel(t, product.category) },
          { label: t('col.supplier'), render: (product) => product.supplier },
          {
            label: t('col.stock'),
            align: 'right',
            render: (product) => (
              <span className="strong">
                {product.stock}
                <span className="muted"> / {product.min}</span>
              </span>
            ),
          },
          { label: t('col.price'), align: 'right', render: (product) => money(product.price) },
          {
            label: t('col.value'),
            align: 'right',
            render: (product) => <span className="strong">{money(product.stock * product.price)}</span>,
          },
          {
            label: t('col.state'),
            align: 'right',
            render: (product) => (
              <Badge tone={stockTone(product)}>{stockLabel(t, product)}</Badge>
            ),
          },
        ]}
      />
    )
  }

  if (page === 'alertes') {
    return (
      <DataTable
        rows={stockAlerts}
        columns={[
          {
            label: t('col.product'),
            render: (product) => <span className="strong">{product.name}</span>,
          },
          { label: t('col.supplier'), render: (product) => product.supplier },
          { label: t('col.stock'), align: 'right', render: (product) => product.stock },
          { label: t('col.threshold'), align: 'right', render: (product) => product.min },
          {
            label: t('col.missing'),
            align: 'right',
            render: (product) => (
              <span className="strong">{t('units.amount', { n: product.min - product.stock })}</span>
            ),
          },
          { label: t('col.action'), align: 'right', render: () => <Badge tone="warn">{t('status.order')}</Badge> },
        ]}
      />
    )
  }

  if (page === 'categories') {
    const total = products.reduce((sum, product) => sum + product.stock * product.price, 0)
    const rows = [...new Set(products.map((product) => product.category))].map((name) => {
      const items = products.filter((product) => product.category === name)
      return {
        name,
        count: items.length,
        value: items.reduce((sum, product) => sum + product.stock * product.price, 0),
      }
    })
    return (
      <DataTable
        rows={rows}
        columns={[
          { label: t('col.category'), render: (row) => <span className="strong">{catLabel(t, row.name)}</span> },
          { label: t('col.references'), align: 'right', render: (row) => row.count },
          { label: t('col.value'), align: 'right', render: (row) => money(row.value) },
          {
            label: t('col.share'),
            align: 'right',
            render: (row) => `${Math.round((row.value / total) * 100)} %`,
          },
        ]}
      />
    )
  }

  if (page === 'mouvements') {
    return (
      <DataTable
        rows={movements}
        columns={[
          { label: t('col.ref'), render: (row) => <span className="muted">{row.id}</span> },
          { label: t('col.product'), render: (row) => <span className="strong">{row.product}</span> },
          {
            label: t('col.type'),
            render: (row) => (
              <Badge tone={row.type === 'Entrée' ? 'ok' : 'muted'}>
                {row.type === 'Entrée' ? t('status.in') : t('status.out')}
              </Badge>
            ),
          },
          { label: t('col.qty'), align: 'right', render: (row) => row.qty },
          { label: t('col.date'), align: 'right', render: (row) => whenLabel(t, row.at) },
          { label: t('col.by'), align: 'right', render: (row) => row.by },
        ]}
      />
    )
  }

  if (page === 'fournisseurs') {
    return (
      <DataTable
        rows={suppliers}
        columns={[
          { label: t('col.supplier'), render: (row) => <span className="strong">{row.name}</span> },
          { label: t('col.city'), render: (row) => row.city },
          { label: t('col.phone'), render: (row) => row.phone },
          { label: t('col.references'), align: 'right', render: (row) => row.products },
          { label: t('col.status'), align: 'right', render: () => <Badge tone="ok">{t('status.active')}</Badge> },
        ]}
      />
    )
  }

  if (page === 'ventes') {
    return (
      <DataTable
        rows={sales}
        columns={[
          { label: t('col.ref'), render: (row) => <span className="muted">{row.ref}</span> },
          { label: t('col.client'), render: (row) => <span className="strong">{row.client}</span> },
          { label: t('col.items'), align: 'right', render: (row) => row.items },
          { label: t('col.total'), align: 'right', render: (row) => <span className="strong">{money(row.total)}</span> },
          { label: t('col.date'), align: 'right', render: (row) => whenLabel(t, row.at) },
          {
            label: t('col.status'),
            align: 'right',
            render: (row) => (
              <Badge tone={row.status === 'Payée' ? 'ok' : 'warn'}>
                {row.status === 'Payée' ? t('status.paid') : t('status.pending')}
              </Badge>
            ),
          },
        ]}
      />
    )
  }

  if (page === 'clients') {
    return (
      <DataTable
        rows={clients}
        columns={[
          { label: t('col.client'), render: (row) => <span className="strong">{row.name}</span> },
          { label: t('col.city'), render: (row) => row.city },
          { label: t('col.phone'), render: (row) => row.phone },
          { label: t('col.commands'), align: 'right', render: (row) => row.orders },
          { label: t('col.totalSpent'), align: 'right', render: (row) => <span className="strong">{money(row.total)}</span> },
        ]}
      />
    )
  }

  if (page === 'factures') {
    return (
      <DataTable
        rows={invoices}
        columns={[
          { label: t('col.invoice'), render: (row) => <span className="strong">{row.ref}</span> },
          { label: t('col.client'), render: (row) => row.client },
          { label: t('col.amount'), align: 'right', render: (row) => <span className="strong">{money(row.total)}</span> },
          { label: t('col.due'), align: 'right', render: (row) => row.due },
          {
            label: t('col.status'),
            align: 'right',
            render: (row) => (
              <Badge
                tone={row.status === 'Payée' ? 'ok' : row.status === 'En retard' ? 'danger' : 'warn'}
              >
                {row.status === 'Payée'
                  ? t('status.paid')
                  : row.status === 'En retard'
                    ? t('status.late')
                    : t('status.pending')}
              </Badge>
            ),
          },
        ]}
      />
    )
  }

  if (page === 'rapports') {
    const max = topSales[0].qty
    return (
      <section className="card">
        <CardHead title={t('report.salesByItem')} action={<span className="muted small">{t('home.last7')}</span>} />
        <ul className="bars">
          {topSales.map((item) => (
            <li key={item.name}>
              <span className="bar-name">{item.name}</span>
              <span className="bar-track">
                <span style={{ width: `${(item.qty / max) * 100}%` }} />
              </span>
              <span className="bar-value">{item.qty}</span>
            </li>
          ))}
        </ul>
      </section>
    )
  }

  return null
}

type ThemeMode = 'light' | 'dark' | 'auto'
type AccentId = 'emerald' | 'ocean' | 'violet' | 'amber' | 'rose' | 'graphite'
type Appearance = { theme: ThemeMode; accent: AccentId }

const themeModes: { id: ThemeMode; labelKey: string; icon: string }[] = [
  { id: 'light', labelKey: 'set.light', icon: 'sun' },
  { id: 'dark', labelKey: 'set.dark', icon: 'moon' },
  { id: 'auto', labelKey: 'set.auto', icon: 'gear' },
]

const accents: { id: AccentId; labelKey: string; from: string; to: string }[] = [
  { id: 'emerald', labelKey: 'accent.emerald', from: '#129469', to: '#0a6647' },
  { id: 'ocean', labelKey: 'accent.ocean', from: '#3b86cf', to: '#174d85' },
  { id: 'violet', labelKey: 'accent.violet', from: '#7a6dd6', to: '#463a91' },
  { id: 'amber', labelKey: 'accent.amber', from: '#d99a2b', to: '#8f5e0a' },
  { id: 'rose', labelKey: 'accent.rose', from: '#d1606f', to: '#8f2f3d' },
  { id: 'graphite', labelKey: 'accent.graphite', from: '#5f706b', to: '#2c3734' },
]

const APPEARANCE_KEY = 'managie.appearance'

function readAppearance(): Appearance {
  try {
    const raw = JSON.parse(localStorage.getItem(APPEARANCE_KEY) ?? 'null') as Partial<Appearance> | null
    const theme = raw?.theme && ['light', 'dark', 'auto'].includes(raw.theme) ? raw.theme : 'light'
    const accent = accents.some((item) => item.id === raw?.accent) ? (raw?.accent as AccentId) : 'emerald'
    return { theme, accent }
  } catch {
    return { theme: 'light', accent: 'emerald' }
  }
}

function resolveTheme(theme: ThemeMode): 'light' | 'dark' {
  if (theme !== 'auto') return theme
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function saveAppearance(value: Appearance) {
  try {
    localStorage.setItem(APPEARANCE_KEY, JSON.stringify(value))
  } catch {
    // Private mode: the theme still applies for this session.
  }
}

const initialAppearance = readAppearance()
document.documentElement.dataset.theme = resolveTheme(initialAppearance.theme)
document.documentElement.dataset.accent = initialAppearance.accent

type SettingsCategory = {
  id: string
  labelKey: string
  icon: string
  descKey: string
}

const settingsCategories: SettingsCategory[] = [
  { id: 'apparence', labelKey: 'set.appearance', icon: 'palette', descKey: 'set.desc.appearance' },
  { id: 'langue', labelKey: 'set.language', icon: 'globe', descKey: 'set.desc.language' },
  { id: 'entreprise', labelKey: 'set.company', icon: 'building', descKey: 'set.desc.company' },
  { id: 'stock', labelKey: 'set.stock', icon: 'layers', descKey: 'set.desc.stock' },
  { id: 'ventes', labelKey: 'set.sales', icon: 'receipt', descKey: 'set.desc.sales' },
  { id: 'notifications', labelKey: 'set.notifications', icon: 'bell', descKey: 'set.desc.notifications' },
  { id: 'equipe', labelKey: 'set.team', icon: 'users', descKey: 'set.desc.team' },
]

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (value: boolean) => void; label: string }) {
  return (
    <button
      className={`toggle${checked ? ' on' : ''}`}
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
    >
      <span />
    </button>
  )
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="set-row">
      <div className="set-text">
        <span className="strong">{label}</span>
        {hint ? <span className="muted">{hint}</span> : null}
      </div>
      <div className="set-control">{children}</div>
    </div>
  )
}

function SettingsModal({
  onClose,
  settings,
  update,
  lang,
  setLang,
  theme,
  setTheme,
  accent,
  setAccent,
  t,
}: {
  onClose: () => void
  settings: AppSettings
  update: (patch: Partial<AppSettings>) => void
  lang: Lang
  setLang: (lang: Lang) => void
  theme: ThemeMode
  setTheme: (theme: ThemeMode) => void
  accent: AccentId
  setAccent: (accent: AccentId) => void
  t: T
}) {
  const [active, setActive] = useState('entreprise')
  const category = settingsCategories.find((item) => item.id === active) ?? settingsCategories[0]

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="settings-modal"
        role="dialog"
        aria-modal="true"
        aria-label={t('set.title')}
        onClick={(event) => event.stopPropagation()}
      >
        <aside className="set-side">
          <p className="set-title">{t('set.title')}</p>
          <div className="set-tabs">
            {settingsCategories.map((item) => (
              <button
                key={item.id}
                className={`set-tab${active === item.id ? ' active' : ''}`}
                onClick={() => setActive(item.id)}
              >
                <Icon name={item.icon} size={16} />
                <span>{t(item.labelKey)}</span>
              </button>
            ))}
          </div>
          <p className="set-version">managie.ma · v1.0</p>
        </aside>

        <section className="set-main">
          <header className="set-head">
            <div>
              <h2>{t(category.labelKey)}</h2>
              <p className="muted">{t(category.descKey)}</p>
            </div>
            <button className="icon-btn" onClick={onClose} aria-label={t('set.close')}>
              <Icon name="close" size={18} />
            </button>
          </header>

          <div className="set-body">
            {active === 'apparence' && (
              <>
                <Field label={t('set.mode')} hint={t('set.modeHint')}>
                  <span />
                </Field>
                <div className="mode-list" role="radiogroup" aria-label={t('set.mode')}>
                  {themeModes.map((item) => (
                    <button
                      key={item.id}
                      className={`mode-opt${theme === item.id ? ' active' : ''}`}
                      role="radio"
                      aria-checked={theme === item.id}
                      onClick={() => setTheme(item.id)}
                    >
                      <span className="mode-top">
                        <span className="mode-ico">
                          <Icon name={item.icon} size={16} />
                        </span>
                        <span className="lang-check">
                          {theme === item.id ? <Icon name="check" size={15} /> : null}
                        </span>
                      </span>
                      <span className={`mode-preview ${item.id}`} aria-hidden="true">
                        <i />
                      </span>
                      <span className="lang-name">{t(item.labelKey)}</span>
                    </button>
                  ))}
                </div>

                <Field label={t('set.accent')} hint={t('set.accentHint')}>
                  <span />
                </Field>
                <div className="swatches" role="radiogroup" aria-label={t('set.accent')}>
                  {accents.map((item) => (
                    <button
                      key={item.id}
                      className={`swatch${accent === item.id ? ' active' : ''}`}
                      role="radio"
                      aria-checked={accent === item.id}
                      onClick={() => setAccent(item.id)}
                    >
                      <span
                        className="swatch-dot"
                        style={{ background: `linear-gradient(135deg, ${item.from}, ${item.to})` }}
                      >
                        {accent === item.id ? <Icon name="check" size={13} /> : null}
                      </span>
                      <span>{t(item.labelKey)}</span>
                    </button>
                  ))}
                </div>
              </>
            )}

            {active === 'langue' && (
              <>
                <Field label={t('set.interfaceLang')} hint={t('set.interfaceLangHint')}>
                  <span />
                </Field>
                <div className="lang-list" role="radiogroup" aria-label={t('set.interfaceLang')}>
                  {languages.map((item) => (
                    <button
                      key={item.id}
                      className={`lang-opt${lang === item.id ? ' active' : ''}`}
                      role="radio"
                      aria-checked={lang === item.id}
                      onClick={() => setLang(item.id)}
                    >
                      <span className="lang-code">{item.code}</span>
                      <span className="lang-name">{item.label}</span>
                      <span className="lang-check">
                        {lang === item.id ? <Icon name="check" size={15} /> : null}
                      </span>
                    </button>
                  ))}
                </div>
              </>
            )}

            {active === 'entreprise' && (
              <>
                <Field label={t('set.companyName')}>
                  <input className="input" value={settings.companyName} onChange={(e) => update({ companyName: e.target.value })} />
                </Field>
                <Field label={t('set.city')}>
                  <input className="input" value={settings.city} onChange={(e) => update({ city: e.target.value })} />
                </Field>
                <Field label="ICE" hint={t('set.iceHint')}>
                  <input className="input" value={settings.ice} onChange={(e) => update({ ice: e.target.value })} />
                </Field>
                <Field label={t('set.currency')} hint={t('set.currencyHint')}>
                  <select className="input" value={settings.currency} onChange={(e) => update({ currency: e.target.value })}>
                    <option value="MAD">{t('cur.MAD')}</option>
                    <option value="EUR">{t('cur.EUR')}</option>
                    <option value="USD">{t('cur.USD')}</option>
                  </select>
                </Field>
              </>
            )}

            {active === 'stock' && (
              <>
                <Field label={t('set.threshold')} hint={t('set.thresholdHint')}>
                  <div className="input-unit">
                    <input
                      className="input"
                      type="number"
                      min={1}
                      max={100}
                      value={settings.threshold}
                      onChange={(e) => update({ threshold: e.target.value })}
                    />
                    <span>%</span>
                  </div>
                </Field>
                <Field label={t('set.unit')}>
                  <select className="input" value={settings.unit} onChange={(e) => update({ unit: e.target.value })}>
                    <option value="Pièce">{t('unit.Pièce')}</option>
                    <option value="Kg">{t('unit.Kg')}</option>
                    <option value="Carton">{t('unit.Carton')}</option>
                  </select>
                </Field>
                <Field label={t('set.autoThreshold')} hint={t('set.autoThresholdHint')}>
                  <Toggle label={t('set.autoThreshold')} checked={settings.autoThreshold} onChange={(value) => update({ autoThreshold: value })} />
                </Field>
              </>
            )}

            {active === 'ventes' && (
              <>
                <Field label={t('set.invoicePrefix')} hint={t('set.invoicePrefixHint')}>
                  <input className="input" value={settings.invoicePrefix} onChange={(e) => update({ invoicePrefix: e.target.value })} />
                </Field>
                <Field label={t('set.tva')}>
                  <div className="input-unit">
                    <input className="input" type="number" min={0} max={30} value={settings.tva} onChange={(e) => update({ tva: e.target.value })} />
                    <span>%</span>
                  </div>
                </Field>
                <Field label={t('set.due')}>
                  <select className="input" value={settings.dueDays} onChange={(e) => update({ dueDays: e.target.value })}>
                    <option value="0">{t('due.0')}</option>
                    <option value="15">{t('due.15')}</option>
                    <option value="30">{t('due.30')}</option>
                    <option value="60">{t('due.60')}</option>
                  </select>
                </Field>
              </>
            )}

            {active === 'notifications' && (
              <>
                <Field label={t('set.lowStock')} hint={t('set.lowStockHint')}>
                  <Toggle label={t('set.lowStock')} checked={settings.lowStock} onChange={(value) => update({ lowStock: value })} />
                </Field>
                <Field label={t('set.dailyReport')} hint={t('set.dailyReportHint')}>
                  <Toggle label={t('set.dailyReport')} checked={settings.dailyReport} onChange={(value) => update({ dailyReport: value })} />
                </Field>
                <Field label={t('set.lateInvoice')} hint={t('set.lateInvoiceHint')}>
                  <Toggle label={t('set.lateInvoice')} checked={settings.lateInvoice} onChange={(value) => update({ lateInvoice: value })} />
                </Field>
                <Field label={t('set.email')}>
                  <input className="input" type="email" value={settings.notifEmail} onChange={(e) => update({ notifEmail: e.target.value })} />
                </Field>
              </>
            )}

            {active === 'equipe' && (
              <ul className="team-list">
                {[
                  ['Youssef Benali', 'role.owner'],
                  ['Nadia El Fassi', 'role.stock'],
                  ['Hamza Radi', 'role.cashier'],
                ].map(([name, roleKey], index) => (
                  <li key={name}>
                    <span className="avatar small">{name.slice(0, 1)}</span>
                    <div className="alert-text">
                      <span className="strong">{name}</span>
                      <span className="muted">{t(roleKey)}</span>
                    </div>
                    <Badge tone={index === 0 ? 'ok' : 'muted'}>
                      {index === 0 ? t('status.admin') : t('status.member')}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <footer className="set-foot">
            <span className="muted small">
              {storageMode === 'supabase' ? t('set.storageSupabase') : t('set.storageDemo')}
            </span>
            <button className="btn" onClick={onClose}>
              {t('set.done')}
            </button>
          </footer>
        </section>
      </div>
    </div>
  )
}

function App() {
  const [page, setPage] = useState<PageId>('accueil')
  const [menu, setMenu] = useState(false)
  const [lang, setLang] = useState<Lang>('fr')
  const [theme, setTheme] = useState<ThemeMode>(initialAppearance.theme)
  const [accent, setAccent] = useState<AccentId>(initialAppearance.accent)
  const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>(() =>
    resolveTheme(initialAppearance.theme),
  )
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [workspace, setWorkspace] = useState<Workspace>(demoWorkspace)
  const [settings, setSettings] = useState<AppSettings>(defaultSettings)
  const saveTimer = useRef<number | undefined>(undefined)
  const t = makeT(lang)
  const alerts = workspace.products.filter((product) => product.stock < product.min)

  useEffect(() => {
    document.documentElement.lang = lang
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'
  }, [lang])

  useEffect(() => {
    const root = document.documentElement
    root.dataset.accent = accent
    saveAppearance({ theme, accent })
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const next = theme === 'auto' ? (media.matches ? 'dark' : 'light') : theme
      root.dataset.theme = next
      setResolvedTheme(next)
    }
    apply()
    if (theme === 'auto') {
      media.addEventListener('change', apply)
      return () => media.removeEventListener('change', apply)
    }
  }, [theme, accent])

  useEffect(() => {
    if (!supabase) return
    let cancelled = false
    void loadWorkspace().then((remote) => {
      if (!cancelled && remote) setWorkspace(remote)
    })
    void loadSettings().then((remote) => {
      if (!cancelled && remote) setSettings((prev) => ({ ...prev, ...remote }))
    })
    return () => {
      cancelled = true
    }
  }, [])

  function updateSettings(patch: Partial<AppSettings>) {
    const next = { ...settings, ...patch }
    setSettings(next)
    if (!supabase) return
    window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => void saveSettings(next), 600)
  }

  function toggleTheme() {
    setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')
  }

  function go(next: PageId) {
    if (next === 'parametres') {
      setSettingsOpen(true)
      setMenu(false)
      return
    }
    setPage(next)
    setMenu(false)
  }

  return (
    <div className={`app${menu ? ' menu-open' : ''}`}>
      <aside className="sidebar">
        <div className="brand">
          <Logo />
          <span className="pill">{t('app.stock')}</span>
        </div>
        <nav>
          {nav.map((group) => (
            <div className="group" key={group.labelKey}>
              <p className="group-label">{t(group.labelKey)}</p>
              {group.items.map((item) => (
                <button
                  key={item.id}
                  className={`nav-item${page === item.id ? ' active' : ''}`}
                  onClick={() => go(item.id)}
                >
                  <Icon name={item.icon} size={17} />
                  <span>{t(item.labelKey)}</span>
                  {item.id === 'alertes' && alerts.length ? <em className="count">{alerts.length}</em> : null}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <p className="side-foot">MANAGIE.MA © 2026</p>
      </aside>

      <div className="main">
        <header className="topbar">
          <button className="icon-btn menu-btn" onClick={() => setMenu((open) => !open)} aria-label={t('nav.menu')}>
            <Icon name="dots" />
          </button>
          <label className="search">
            <Icon name="search" size={17} />
            <input placeholder={t('topbar.search')} aria-label={t('topbar.search')} />
            <kbd>⌘K</kbd>
          </label>
          <div className="top-right">
            <button className="icon-btn" onClick={toggleTheme} aria-label={t('topbar.theme')}>
              <Icon name={resolvedTheme === 'dark' ? 'sun' : 'moon'} size={18} />
            </button>
            <button className="icon-btn" aria-label={t('topbar.notifications')}>
              <Icon name="bell" size={18} />
              <span className="dot" />
            </button>
            <div className="user">
              <span className="avatar">YB</span>
              <div className="user-text">
                <span className="strong">Youssef B.</span>
                <span className="muted">{t('app.city')}</span>
              </div>
            </div>
          </div>
        </header>

        <main className="content">
          {page !== 'accueil' && (
            <div className="page-head">
              <div>
                <h1>{t(`title.${page}`)}</h1>
                <p>{t(`sub.${page}`)}</p>
              </div>
            </div>
          )}
          {page === 'accueil' ? (
            <Home go={go} t={t} lang={lang} data={workspace} alerts={alerts} />
          ) : (
            <ListPage page={page} t={t} data={workspace} alerts={alerts} />
          )}
        </main>
      </div>

      {settingsOpen && (
        <SettingsModal
          onClose={() => setSettingsOpen(false)}
          settings={settings}
          update={updateSettings}
          lang={lang}
          setLang={setLang}
          theme={theme}
          setTheme={setTheme}
          accent={accent}
          setAccent={setAccent}
          t={t}
        />
      )}
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
