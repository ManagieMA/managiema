import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ScrollText, Search, ShieldCheck } from 'lucide-react'
import { unwrap } from '@managie/api-client'
import { Badge, Button, Card, EmptyState, InlineAlert, Input, PageHeader, Skeleton, useToast } from '@managie/ui-web'
import { api, verifyAuditChain, type AuditVerifyResult } from '@/lib/api'
import { errorMessage } from '@/lib/format'
import { useI18n } from '@/lib/i18n'

export function AuditPage() {
  const { t, dateTime } = useI18n()
  const toast = useToast()
  const [search, setSearch] = useState('')
  const [verifying, setVerifying] = useState(false)
  const [verifyResult, setVerifyResult] = useState<AuditVerifyResult | null>(null)
  const [verifyError, setVerifyError] = useState<string | null>(null)
  const query = useQuery({ queryKey: ['audit'], queryFn: async () => unwrap(await api.GET('/v1/audit', { params: { query: { limit: 300 } } })) })
  const rows = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return (query.data ?? []).filter((row) => !needle || row.action.toLowerCase().includes(needle) || row.entity.toLowerCase().includes(needle) || (row.entity_id ?? '').toLowerCase().includes(needle))
  }, [query.data, search])

  const verify = async () => {
    setVerifyError(null)
    setVerifyResult(null)
    setVerifying(true)
    try {
      const result = await verifyAuditChain()
      setVerifyResult(result)
      if (result.valid) {
        toast.success(t('audit.verifyOk', { count: result.checked }))
      } else {
        toast.error(t('audit.verifyFail', { message: result.message ?? '' }))
      }
    } catch (err) {
      setVerifyError(errorMessage(t, err))
      toast.error(errorMessage(t, err))
    } finally {
      setVerifying(false)
    }
  }

  return (
    <div className="page">
      <PageHeader
        title={t('nav.audit')}
        description={t('settings.audit')}
        actions={
          <Button variant="secondary" icon={<ShieldCheck className="icon" aria-hidden="true" />} loading={verifying} onClick={() => void verify()}>
            {t('audit.verify')}
          </Button>
        }
      />
      {query.error ? <InlineAlert tone="danger">{errorMessage(t, query.error)}</InlineAlert> : null}
      {verifyError ? <InlineAlert tone="danger">{verifyError}</InlineAlert> : null}
      {verifyResult ? (
        <InlineAlert tone={verifyResult.valid ? 'success' : 'danger'}>
          {verifyResult.valid
            ? t('audit.verifyOk', { count: verifyResult.checked })
            : t('audit.verifyFail', { message: verifyResult.message ?? '' })}
        </InlineAlert>
      ) : null}
      <p className="small muted" style={{ margin: 0 }}>
        {t('audit.verifyHint')}
      </p>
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
            <EmptyState icon={<ScrollText className="icon" aria-hidden="true" />} title={t('audit.emptyTitle')} description={t('audit.emptyHint')} />
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>{t('table.date')}</th>
                  <th>{t('audit.action')}</th>
                  <th>{t('audit.entity')}</th>
                  <th>{t('audit.payload')}</th>
                  <th>{t('audit.hash')}</th>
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
                      <div className="small muted mono">#{row.id}</div>
                    </td>
                    <td>
                      <span className="small muted mono" title={row.hash}>
                        {row.hash.slice(0, 12)}…
                      </span>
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
