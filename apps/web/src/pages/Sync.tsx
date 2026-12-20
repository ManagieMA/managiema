import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, RefreshCw, Trash2 } from 'lucide-react'
import { Button, Card, EmptyState, PageHeader, useToast } from '@managie/ui-web'
import type { OutboxCommand } from '@managie/sync'
import {
  discardAllRejected,
  discardRejected,
  pendingCommands,
  rejectedCommands,
  requestSync,
  retryRejected,
  subscribeOutbox,
  type RejectedCommand,
} from '@/lib/offline'
import { useI18n } from '@/lib/i18n'

function payloadPreview(payload: unknown): string {
  try {
    return JSON.stringify(payload)
  } catch {
    return String(payload)
  }
}

export function SyncPage() {
  const { t, dateTime } = useI18n()
  const toast = useToast()
  const [pending, setPending] = useState<OutboxCommand[]>([])
  const [rejected, setRejected] = useState<RejectedCommand[]>([])
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(async () => {
    try {
      const [queued, failed] = await Promise.all([pendingCommands(), rejectedCommands()])
      setPending(queued)
      setRejected(failed)
    } catch {
      // Keep the last known list if local storage temporarily fails.
    }
  }, [])

  useEffect(() => {
    void refresh()
    const unsubscribe = subscribeOutbox(() => void refresh())
    const interval = window.setInterval(() => void refresh(), 5000)
    return () => {
      unsubscribe()
      window.clearInterval(interval)
    }
  }, [refresh])

  const retry = async (ids?: string[]) => {
    setBusy(true)
    try {
      const restored = await retryRejected(ids)
      await refresh()
      if (restored > 0) toast.success(t('sync.retryQueued', { count: restored }))
    } catch {
      toast.error(t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  const discard = async (ids?: string[]) => {
    const message = ids ? t('sync.discardConfirm') : t('sync.discardAllConfirm')
    if (!window.confirm(message)) return
    setBusy(true)
    try {
      const removed = ids ? await discardRejected(ids) : await discardAllRejected()
      await refresh()
      if (removed > 0) toast.success(t('sync.discarded', { count: removed }))
    } catch {
      toast.error(t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  const nothing = pending.length === 0 && rejected.length === 0

  return (
    <div className="page">
      <PageHeader
        title={t('sync.title')}
        description={t('sync.description')}
        actions={
          <Button variant="secondary" icon={<RefreshCw className="icon" aria-hidden="true" />} onClick={() => { void refresh(); requestSync() }}>
            {t('common.retry')}
          </Button>
        }
      />
      {nothing ? <EmptyState icon={<AlertTriangle className="icon" aria-hidden="true" />} title={t('sync.emptyTitle')} description={t('sync.emptyHint')} /> : null}

      <Card>
        <div className="card-pad" style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <h2 className="section-title" style={{ margin: 0 }}>{t('sync.pendingTitle')}</h2>
            <p className="small muted" style={{ margin: 0 }}>{t('shell.pendingCommands', { count: pending.length })}</p>
          </div>
          <Button variant="secondary" size="sm" disabled={busy || pending.length === 0} onClick={() => requestSync()}>
            {t('common.retry')}
          </Button>
        </div>
        {pending.length === 0 ? (
          <div className="card-pad small muted">{t('sync.pendingEmpty')}</div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t('sync.queuedAt')}</th>
                  <th>{t('sync.title')}</th>
                  <th>{t('sync.payload')}</th>
                </tr>
              </thead>
              <tbody>
                {pending.map((command) => (
                  <tr key={command.id}>
                    <td>{dateTime(command.createdAt)}</td>
                    <td>
                      <strong className="mono">{command.commandType}</strong>
                      <div className="small muted mono">{command.id}</div>
                    </td>
                    <td>
                      <div className="code-block" style={{ maxHeight: 90 }}>{payloadPreview(command.payload)}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <div className="card-pad" style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <h2 className="section-title" style={{ margin: 0 }}>{t('sync.rejectedTitle')}</h2>
            <p className="small muted" style={{ margin: 0 }}>{t('shell.rejectedCount', { count: rejected.length })}</p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Button variant="secondary" size="sm" disabled={busy || rejected.length === 0} onClick={() => void retry()}>
              {t('sync.retryAll')}
            </Button>
            <Button variant="danger" size="sm" icon={<Trash2 className="icon" aria-hidden="true" />} disabled={busy || rejected.length === 0} onClick={() => void discard()}>
              {t('sync.discardAll')}
            </Button>
          </div>
        </div>
        {rejected.length === 0 ? (
          <div className="card-pad small muted">{t('sync.rejectedEmpty')}</div>
        ) : (
          <div className="stack card-pad">
            {rejected.map((entry) => (
              <div key={entry.id} className="card" style={{ padding: 12 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
                  <div>
                    <strong className="mono">{entry.commandType}</strong>
                    <span className="small muted"> · {entry.code}</span>
                    <div className="small">{entry.message}</div>
                    <div className="small muted">
                      {t('sync.rejectedAt')} {dateTime(entry.rejectedAt)} · <span className="mono">{entry.id}</span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <Button variant="secondary" size="sm" disabled={busy} onClick={() => void retry([entry.id])}>
                      {t('common.retry')}
                    </Button>
                    <Button variant="danger" size="sm" disabled={busy} onClick={() => void discard([entry.id])}>
                      {t('sync.discard')}
                    </Button>
                  </div>
                </div>
                <div className="code-block" style={{ maxHeight: 90, marginTop: 8 }}>{payloadPreview(entry.command?.payload)}</div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}
