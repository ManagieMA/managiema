import type { OutboxCommand, OutboxStorage, PushResult, SyncOutcome } from '@managie/sync'
import { api, apiBridge, tokens } from './api'
import { unwrap } from '@managie/api-client'

/** IndexedDB-backed outbox in browsers, scoped per tenant business. */
const storages = new Map<string, OutboxStorage>()

async function getOutbox(): Promise<OutboxStorage> {
  const scope = apiBridge.businessId ?? 'none'
  const existing = storages.get(scope)
  if (existing) return existing
  const mod = await import('@managie/sync')
  const storage: OutboxStorage = typeof indexedDB !== 'undefined' ? new mod.IndexedDbOutbox(`managie-outbox-${scope}`) : new mod.MemoryOutbox()
  storages.set(scope, storage)
  return storage
}

export async function queueSale(payload: Record<string, unknown>): Promise<string> {
  const { createCommand } = await import('@managie/sync')
  const command = createCommand('sale.create', payload)
  const outbox = await getOutbox()
  await outbox.add(command)
  return command.id
}

export async function pendingCount(): Promise<number> {
  const outbox = await getOutbox()
  return (await outbox.list()).length
}

/** Push all queued commands through /v1/sync/push. Returns counts + rejected commands. */
export async function flushOutbox(): Promise<PushResult> {
  const scope = apiBridge.businessId
  if (!scope) return { applied: 0, duplicates: 0, rejected: [], retry: [] }
  const outbox = await getOutbox()
  const outcomeMod = await import('@managie/sync')
  return outcomeMod.pushOutbox(outbox, async (commands: OutboxCommand[]) => {
    // Abort if the active tenant changed mid-flight so commands never cross tenants.
    if (apiBridge.businessId !== scope) throw new Error('business changed')
    const response = await api.POST('/v1/sync/push', {
      body: {
        commands: commands.map((command) => ({
          id: command.id,
          command_type: command.commandType,
          created_at: command.createdAt,
          payload: command.payload,
        })),
      },
    })
    const data = unwrap(response)
    const results: SyncOutcome[] = data.results.map((item) => {
      if (item.status === 'applied') return { id: item.id, status: 'applied' }
      if (item.status === 'duplicate') return { id: item.id, status: 'duplicate' }
      return { id: item.id, status: 'rejected', code: item.code, message: item.message }
    })
    return { results }
  }, 50, { retainRejected: true })
}

/** Pull changes after the stored cursor (used to refresh data when back online). */
export async function pullServerChanges(apply: (changes: unknown[]) => Promise<void> | void): Promise<number> {
  const scope = apiBridge.businessId
  if (!scope) return 0
  const outbox = await getOutbox()
  const { pullChanges } = await import('@managie/sync')
  const changes = await pullChanges(
    outbox,
    async (cursor) => {
      if (apiBridge.businessId !== scope) throw new Error('business changed')
      const response = await api.GET('/v1/sync/pull', { params: { query: { cursor, limit: 200 } } })
      const data = unwrap(response)
      return {
        cursor: data.cursor,
        changes: data.changes.map((c) => ({
          seq: c.seq,
          at: c.at,
          entity: c.entity,
          entityId: c.entity_id ?? null,
          op: c.op,
          payload: c.payload,
        })),
      }
    },
    async (list) => {
      await apply(list)
    },
  )
  return changes.length
}

export function hasSession(): boolean {
  return Boolean(tokens.accessToken && apiBridge.businessId)
}
