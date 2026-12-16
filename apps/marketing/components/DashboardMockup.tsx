import {
  demoSummary,
  formatMoney,
  formatNumber,
  sampleContacts,
  sampleInvoices,
  sampleSales,
  sampleStock,
  sampleStockValue,
  type Locale,
} from '../content'
import { centimes } from '@managie/domain'
import type { Messages } from '../lib/messages'

type Props = { locale: Locale; messages: Messages; variant?: 'hero' | 'stock' | 'sales' }

export function DashboardMockup({ locale, messages, variant = 'hero' }: Props) {
  const m = messages.home.mockup
  const max = Math.max(...sampleSales.map((s) => s.pct), 1)
  return (
    <div className={variant === 'hero' ? 'arch-frame' : 'arch-frame arch-frame-flat'}>
      <div className="mock-window" role="img" aria-label={m.title}>
        <div className="mock-top" aria-hidden="true">
          <span className="mock-dot" />
          <span className="mock-dot" />
          <span className="mock-dot" />
          <span className="mock-top-title">{m.title}</span>
        </div>
        <div className="mock-body">
          <div className="mock-side" aria-hidden="true">
            {m.sidebar.map((item, i) => (
              <div key={item} className={i === 0 ? 'mock-side-item active' : 'mock-side-item'}>
                {item}
              </div>
            ))}
          </div>
          <div className="mock-main">
            <div className="mock-metrics">
              <div className="mock-metric">
                <span className="mock-metric-label">{m.stockValue}</span>
                <span className="mock-metric-value">{formatMoney(sampleStockValue, locale)}</span>
              </div>
              <div className="mock-metric">
                <span className="mock-metric-label">{m.salesToday}</span>
                <span className="mock-metric-value">
                  {formatNumber(demoSummary.todaySalesCount, locale)}
                </span>
              </div>
              <div className="mock-metric">
                <span className="mock-metric-label">{m.alerts}</span>
                <span className="mock-metric-value alert">
                  {formatNumber(sampleStock.length, locale)}
                </span>
              </div>
            </div>

            {(variant === 'hero' || variant === 'stock') && (
              <div className="mock-panel">
                <div className="mock-panel-title">
                  <span>{m.tableTitle}</span>
                  <span className="mock-panel-sub">{m.alertsHint}</span>
                </div>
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
                    {sampleStock.map((item) => {
                      const low = item.qty < item.min
                      return (
                        <tr key={item.name}>
                          <td>{item.name}</td>
                          <td>{formatNumber(item.qty, locale)}</td>
                          <td>{formatNumber(item.min, locale)}</td>
                          <td>
                            <span
                              className={low ? 'status-pill status-low' : 'status-pill status-ok'}
                            >
                              {low ? m.statusLow : m.statusOk}
                            </span>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {(variant === 'hero' || variant === 'sales') && (
              <div className="mock-panel">
                <div className="mock-panel-title">
                  <span>{variant === 'sales' ? m.invoicesTitle : m.chartTitle}</span>
                </div>
                {variant === 'sales' ? (
                  <table className="mock-table">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>{m.contactsTitle}</th>
                        <th>{m.total}</th>
                        <th>{m.colStatus}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sampleInvoices.map((inv) => (
                        <tr key={inv.id}>
                          <td>{inv.id}</td>
                          <td>{inv.name}</td>
                          <td>{formatMoney(inv.total, locale)}</td>
                          <td>
                            <span
                              className={`status-pill status-${inv.status === 'paid' ? 'ok' : inv.status}`}
                            >
                              {m.invoices[inv.status]}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <div className="bar-list">
                    {sampleSales.map((sale) => (
                      <div key={sale.name} className="bar-row">
                        <span className="bar-name">{sale.name}</span>
                        <div className="bar-track" aria-hidden="true">
                          <div
                            className="bar-fill"
                            style={{ width: `${(sale.pct / max) * 100}%` }}
                          />
                        </div>
                        <span className="bar-value">
                          {formatMoney(centimes(Number(sale.amount)), locale)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {variant === 'sales' && (
              <div className="mock-panel">
                <div className="mock-panel-title">
                  <span>{m.contactsTitle}</span>
                </div>
                <table className="mock-table">
                  <thead>
                    <tr>
                      <th>{m.colItem}</th>
                      <th>{m.type}</th>
                      <th>{m.city}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sampleContacts.map((c) => (
                      <tr key={c.name}>
                        <td>{c.name}</td>
                        <td>{m.contacts[c.kind]}</td>
                        <td>{c.city}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
      <p className="sample-note">{messages.common.sampleData}</p>
    </div>
  )
}
