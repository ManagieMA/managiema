import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  FileText,
  LayoutDashboard,
  Package,
  Receipt,
  ScrollText,
  Search,
  Settings,
  ShoppingCart,
  Tags,
  Truck,
  Users,
  Warehouse,
} from 'lucide-react'
import { unwrap } from '@managie/api-client'
import { api } from '@/lib/api'
import { useI18n } from '@/lib/i18n'

interface Entry {
  label: string
  to: string
  icon: typeof Search
  keywords: string
}

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useI18n()
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  const entries = useMemo<Entry[]>(
    () => [
      { label: t('nav.overview'), to: '/home', icon: LayoutDashboard, keywords: 'accueil home dashboard' },
      { label: t('nav.pos'), to: '/pos', icon: ShoppingCart, keywords: 'caisse pos vente' },
      { label: t('nav.products'), to: '/products', icon: Package, keywords: 'produits products catalogue' },
      { label: t('nav.categories'), to: '/categories', icon: Tags, keywords: 'categories' },
      { label: t('nav.suppliers'), to: '/suppliers', icon: Truck, keywords: 'fournisseurs suppliers' },
      { label: t('nav.customers'), to: '/customers', icon: Users, keywords: 'clients customers ardoise credit' },
      { label: t('nav.inventory'), to: '/stock', icon: Warehouse, keywords: 'inventaire stock inventaire comptage' },
      { label: t('nav.movements'), to: '/movements', icon: ArrowLeftRight, keywords: 'mouvements movements stock' },
      { label: t('nav.alerts'), to: '/alerts', icon: Bell, keywords: 'alertes alerts stock' },
      { label: t('nav.sales'), to: '/sales', icon: Receipt, keywords: 'ventes sales tickets' },
      { label: t('nav.invoices'), to: '/documents', icon: FileText, keywords: 'factures invoices documents devis avoir' },
      { label: t('nav.reports'), to: '/reports', icon: BarChart3, keywords: 'rapports reports tva marge' },
      { label: t('nav.settings'), to: '/settings', icon: Settings, keywords: 'parametres settings' },
      { label: t('nav.audit'), to: '/audit', icon: ScrollText, keywords: 'audit journal' },
    ],
    [t],
  )

  const { data: products = [] } = useQuery({
    queryKey: ['products'],
    enabled: open,
    queryFn: async () => unwrap(await api.GET('/v1/products')),
    staleTime: 30_000,
  })

  useEffect(() => {
    if (open) {
      setQuery('')
      window.setTimeout(() => inputRef.current?.focus(), 20)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [open, onClose])

  if (!open) return null

  const needle = query.trim().toLowerCase()
  const filteredEntries = entries.filter((entry) => !needle || entry.label.toLowerCase().includes(needle) || entry.keywords.includes(needle))
  const matchedProducts = needle
    ? products
        .filter((p) => p.name.toLowerCase().includes(needle) || p.sku.toLowerCase().includes(needle) || p.barcodes.some((code) => code.toLowerCase().includes(needle)))
        .slice(0, 6)
    : products.slice(0, 4)

  const go = (to: string) => {
    onClose()
    void navigate({ to })
  }

  return (
    <div className="command-overlay" role="presentation" onClick={onClose}>
      <div className="command-panel" role="dialog" aria-modal="true" aria-label={t('shell.search')} onClick={(event) => event.stopPropagation()}>
        <div className="command-input-row">
          <Search className="icon muted" aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('shell.searchPlaceholder')}
            aria-label={t('shell.search')}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                const first = filteredEntries[0]
                if (first) go(first.to)
              }
            }}
          />
          <kbd className="small muted">Échap</kbd>
        </div>
        <div className="command-list">
          {matchedProducts.length > 0 ? (
            <>
              <p className="command-section">{t('nav.products')}</p>
              {matchedProducts.map((product) => (
                <button key={product.id} type="button" className="command-item" onClick={() => go('/products')}>
                  <Package className="icon" aria-hidden="true" />
                  <span className="grow truncate">{product.name}</span>
                  <span className="small muted mono">{product.sku}</span>
                </button>
              ))}
            </>
          ) : null}
          <p className="command-section">{t('shell.search')}</p>
          {filteredEntries.length === 0 ? (
            <p className="empty-desc" style={{ padding: '12px 14px' }}>
              {t('shell.noResults')}
            </p>
          ) : (
            filteredEntries.map((entry) => {
              const Icon = entry.icon
              return (
                <button key={entry.to} type="button" className="command-item" onClick={() => go(entry.to)}>
                  <Icon className="icon" aria-hidden="true" />
                  <span className="grow truncate">{entry.label}</span>
                </button>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}
