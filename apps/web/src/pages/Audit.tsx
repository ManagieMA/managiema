import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ScrollText, Search } from 'lucide-react'
import { unwrap } from '@managie/api-client'
import { Badge, Card, EmptyState, InlineAlert, Input, PageHeader, Skeleton } from '@managie/ui-web'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/format'
import { useI18n } from '@/lib/i18n'

export function AuditPage() {
  const { t, dateTime } = useI18n()
  const [search, setSearch] = useState('')
  const query = useQuery({ queryKey: ['audit'], queryFn: async () => unwrap(await api.GET('/v1/audit', { params: { query: { limit: 300 } } })) })
  const rows = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return (query.data ?? []).filter((row) => !needle || row.action.toLowerCase().includes(needle) || row.entity.toLowerCase().includes(needle) || (row.entity_id ?? '').toLowerCase().includes(needle))
  }, [query.data, search])

  return (
    <div className="page">
      <PageHeader title={t('nav.audit')} description={t('settings.audit')} />
      {query.error ? <InlineAlert tone="danger">{errorMessage(t, query.error)}</InlineAlert> : null}
      <Card className="card-flush">
        <div className="card-pad">
          <div className="search-input" style={{ maxWidth: 380 }}>
            <Search className="icon" aria-hidden="true" />
            <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('common.search')} aria-label={t('common.search')} />
          </div>
        </div>
        <div className="table-wrap">
          {query.isLoading ? (
            <div className="card-pad stack">
              <Skeleton />
              <Skeleton />
              <Skeleton />
            </div>
          ) : rows.length === 0 ? (
            <EmptyState icon={<ScrollText className="icon" aria-hidden="true" />} title={t('common.emptyTitle')} description={t('common.emptyMessage')} />
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>{t('table.date')}</th>
                  <th>{t('common.actions')}</th>
                  <th>{t('table.reference')}</th>
                  <th>{t('settings.audit')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td>{dateTime(row.at)}</td>
                    <td>
                      <Badge tone={row.action.includes('delete') || row.action.includes('void') ? 'danger' : row.action.includes('issue') || row.action.includes('create') ? 'info' : 'neutral'}>{row.action}</Badge>
                    </td>
                    <td>
                      <strong className="mono">{row.entity}</strong>
                      <div className="small muted mono">{row.entity_id ?? '—'}</div>
                    </td>
                    <td>
                      <div className="code-block" style={{ maxHeight: 90 }}>
                        {JSON.stringify(row.payload)}
                      </div>
                      <div className="small muted mono" title={row.hash}>
                        #{row.id} · {row.hash.slice(0, 12)}…
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Card>
    </div>
  )
}
