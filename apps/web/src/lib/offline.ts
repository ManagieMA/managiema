import type { OutboxCommand, OutboxStorage, PushResult, SyncOutcome } from '@managie/sync'
import { api, apiBridge, tokens } from './api'
import { unwrap } from '@managie/api-client'

/** IndexedDB-backed outbox in browsers; the sync package also ships a memory outbox for tests. */
let storage: OutboxStorage | null = null

async function getOutbox(): Promise<OutboxStorage> {
  if (storage) return storage
  const mod = await import('@managie/sync')
  if (typeof indexedDB !== 'undefined') {
    storage = new mod.IndexedDbOutbox()
  } else {
    storage = new mod.MemoryOutbox()
  }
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
  const outbox = await getOutbox()
  const outcomeMod = await import('@managie/sync')
  return outcomeMod.pushOutbox(outbox, async (commands: OutboxCommand[]) => {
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
  })
}

/** Pull changes after the stored cursor (used to refresh data when back online). */
export async function pullServerChanges(apply: (changes: unknown[]) => Promise<void> | void): Promise<number> {
  const outbox = await getOutbox()
  const { pullChanges } = await import('@managie/sync')
  const changes = await pullChanges(
    outbox,
    async (cursor) => {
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

