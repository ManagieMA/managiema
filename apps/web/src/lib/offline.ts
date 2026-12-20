import type { OutboxCommand, OutboxStorage, PushResult, SyncOutcome } from '@managie/sync'
import { unwrap } from '@managie/api-client'
import { api, apiBridge, tokens } from './api'

export interface RejectedCommand {
  id: string
  commandType: string
  code: string
  message: string
  rejectedAt: string
  command: OutboxCommand
}

/** IndexedDB-backed outbox in browsers, scoped per tenant business. */
const storages = new Map<string, OutboxStorage>()
const rejectedDbs = new Map<string, Promise<IDBDatabase>>()
const memoryRejected = new Map<string, RejectedCommand[]>()
const locks = new Map<string, Promise<void>>()
export const OUTBOX_EVENT = 'managie:outbox-change'
export const OUTBOX_SYNC_EVENT = 'managie:outbox-sync'

function withLock<T>(key: string, task: () => Promise<T>): Promise<T> {
  const previous = locks.get(key) ?? Promise.resolve()
  const run = previous.then(task, task)
  const tail = run.then(
    () => undefined,
    () => undefined,
  )
  locks.set(key, tail)
  void tail.finally(() => {
    if (locks.get(key) === tail) locks.delete(key)
  })
  return run
}

function notifyOutboxChanged(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(OUTBOX_EVENT))
}

/** Subscribe to local outbox/rejected changes so the shell can refresh and trigger sync. */
export function subscribeOutbox(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined
  window.addEventListener(OUTBOX_EVENT, listener)
  return () => window.removeEventListener(OUTBOX_EVENT, listener)
}

/** Ask the mounted shell to flush the current tenant's outbox immediately. */
export function requestSync(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(OUTBOX_SYNC_EVENT))
}

export function subscribeSyncRequests(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined
  window.addEventListener(OUTBOX_SYNC_EVENT, listener)
  return () => window.removeEventListener(OUTBOX_SYNC_EVENT, listener)
}

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined'
}

function openRejectedDb(name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains('rejected')) db.createObjectStore('rejected', { keyPath: 'id' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('indexedDB open failed'))
  })
}

function rejectedDb(scope: string): Promise<IDBDatabase> {
  const name = `managie-rejected-${scope}`
  let promise = rejectedDbs.get(name)
  if (!promise) {
    promise = openRejectedDb(name)
    rejectedDbs.set(name, promise)
    void promise.catch(() => rejectedDbs.delete(name))
  }
  return promise
}

function memoryPutRejected(scope: string, entries: RejectedCommand[]): void {
  const merged = new Map((memoryRejected.get(scope) ?? []).map((entry) => [entry.id, entry]))
  for (const entry of entries) merged.set(entry.id, entry)
  memoryRejected.set(scope, [...merged.values()])
}

async function readRejectedCore(scope: string): Promise<RejectedCommand[]> {
  if (!hasIndexedDb()) return [...(memoryRejected.get(scope) ?? [])]
  try {
    const db = await rejectedDb(scope)
    return await new Promise<RejectedCommand[]>((resolve, reject) => {
      const request = db.transaction('rejected', 'readonly').objectStore('rejected').getAll()
      request.onsuccess = () => resolve(request.result as RejectedCommand[])
      request.onerror = () => reject(request.error ?? new Error('indexedDB read failed'))
    })
  } catch {
    return [...(memoryRejected.get(scope) ?? [])]
  }
}

async function putRejectedCore(scope: string, entries: RejectedCommand[]): Promise<void> {
  if (entries.length === 0) return
  memoryPutRejected(scope, entries)
  if (!hasIndexedDb()) return
  try {
    const db = await rejectedDb(scope)
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('rejected', 'readwrite')
      const store = tx.objectStore('rejected')
      for (const entry of entries) store.put(entry)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error ?? new Error('indexedDB write failed'))
      tx.onabort = () => reject(tx.error ?? new Error('indexedDB write aborted'))
    })
  } catch {
    // Memory copy above keeps rejected commands reviewable for this tab.
  }
}

async function deleteRejectedCore(scope: string, ids: string[]): Promise<void> {
  const remove = new Set(ids)
  memoryRejected.set(scope, (memoryRejected.get(scope) ?? []).filter((entry) => !remove.has(entry.id)))
  if (!hasIndexedDb()) return
  try {
    const db = await rejectedDb(scope)
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('rejected', 'readwrite')
      const store = tx.objectStore('rejected')
      for (const id of ids) store.delete(id)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error ?? new Error('indexedDB delete failed'))
      tx.onabort = () => reject(tx.error ?? new Error('indexedDB delete aborted'))
    })
  } catch {
    // Memory store is already updated.
  }
}

async function clearRejectedCore(scope: string): Promise<void> {
  memoryRejected.delete(scope)
  if (!hasIndexedDb()) return
  try {
    const db = await rejectedDb(scope)
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('rejected', 'readwrite')
      tx.objectStore('rejected').clear()
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error ?? new Error('indexedDB clear failed'))
      tx.onabort = () => reject(tx.error ?? new Error('indexedDB clear aborted'))
    })
  } catch {
    // Memory store is already cleared.
  }
}

function rejectedLockKey(scope: string): string {
  return `rejected:${scope}`
}

async function getOutbox(scope: string): Promise<OutboxStorage> {
  const existing = storages.get(scope)
  if (existing) return existing
  const mod = await import('@managie/sync')
  const storage: OutboxStorage =
    typeof indexedDB !== 'undefined' ? new mod.IndexedDbOutbox(`managie-outbox-${scope}`) : new mod.MemoryOutbox()
  storages.set(scope, storage)
  return storage
}

export async function queueSale(payload: Record<string, unknown>): Promise<string> {
  const scope = apiBridge.businessId
  if (!scope) throw new Error('No active business')
  const { createCommand } = await import('@managie/sync')
  const command = createCommand('sale.create', payload)
  const outbox = await getOutbox(scope)
  await outbox.add(command)
  notifyOutboxChanged()
  requestSync()
  return command.id
}

export async function pendingCount(): Promise<number> {
  const scope = apiBridge.businessId
  if (!scope) return 0
  const outbox = await getOutbox(scope)
  return (await outbox.list()).length
}

/** Queued commands for the current tenant, oldest first. */
export async function pendingCommands(): Promise<OutboxCommand[]> {
  const scope = apiBridge.businessId
  if (!scope) return []
  const outbox = await getOutbox(scope)
  return outbox.list()
}

/** Push all queued commands through /v1/sync/push. Rejected commands move to durable review storage. */
export async function flushOutbox(): Promise<PushResult> {
  const scope = apiBridge.businessId
  if (!scope) return { applied: 0, duplicates: 0, rejected: [], retry: [] }
  const outbox = await getOutbox(scope)
  const outcomeMod = await import('@managie/sync')
  const result = await outcomeMod.pushOutbox(outbox, async (commands: OutboxCommand[]) => {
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
    const rejectedResults = results.filter(
      (item): item is Extract<SyncOutcome, { status: 'rejected' }> => item.status === 'rejected',
    )
    if (rejectedResults.length > 0) {
      const byId = new Map(commands.map((command) => [command.id, command]))
      const now = new Date().toISOString()
      const entries: RejectedCommand[] = []
      for (const item of rejectedResults) {
        const command = byId.get(item.id)
        if (!command) continue
        entries.push({
          id: item.id,
          commandType: command.commandType,
          code: item.code,
          message: item.message,
          rejectedAt: now,
          command,
        })
      }
      // Persist before pushOutbox removes the rejected commands from the outbox.
      if (entries.length > 0) {
        await withLock(rejectedLockKey(scope), () => putRejectedCore(scope, entries))
      }
    }
    return { results }
  }, 50)
  if (
    (result.applied > 0 || result.duplicates > 0 || result.rejected.length > 0 || result.retry.length > 0) &&
    apiBridge.businessId === scope
  ) {
    notifyOutboxChanged()
  }
  return result
}

/** Rejected commands retained for review, newest first. */
export async function rejectedCommands(): Promise<RejectedCommand[]> {
  const scope = apiBridge.businessId
  if (!scope) return []
  const list = await withLock(rejectedLockKey(scope), () => readRejectedCore(scope))
  return list.sort((a, b) => b.rejectedAt.localeCompare(a.rejectedAt))
}

/** Move rejected commands (all, or only the given ids) back into the outbox so the scheduler can retry them. */
export async function retryRejected(ids?: string[]): Promise<number> {
  const scope = apiBridge.businessId
  if (!scope) return 0
  const wanted = ids ? new Set(ids) : null
  const restored = await withLock(rejectedLockKey(scope), async () => {
    const allRejected = await readRejectedCore(scope)
    const rejected = wanted ? allRejected.filter((entry) => wanted.has(entry.id)) : allRejected
    if (rejected.length === 0) return 0
    const outbox = await getOutbox(scope)
    const pending = await outbox.list()
    const pendingIds = new Set(pending.map((command) => command.id))
    const restoredIds: string[] = []
    for (const entry of rejected) {
      if (entry.command && !pendingIds.has(entry.command.id)) {
        await outbox.add(entry.command)
        pendingIds.add(entry.command.id)
      }
      restoredIds.push(entry.id)
    }
    await deleteRejectedCore(scope, restoredIds)
    return restoredIds.length
  })
  if (restored > 0) {
    notifyOutboxChanged()
    requestSync()
  }
  return restored
}

/** Permanently discard selected rejected commands (explicit user action). */
export async function discardRejected(ids: string[]): Promise<number> {
  const scope = apiBridge.businessId
  if (!scope || ids.length === 0) return 0
  const removed = await withLock(rejectedLockKey(scope), async () => {
    const rejected = await readRejectedCore(scope)
    const wanted = new Set(ids)
    const matching = rejected.filter((entry) => wanted.has(entry.id)).map((entry) => entry.id)
    if (matching.length > 0) await deleteRejectedCore(scope, matching)
    return matching.length
  })
  if (removed > 0) notifyOutboxChanged()
  return removed
}

/** Permanently discard every rejected command for the current tenant. */
export async function discardAllRejected(): Promise<number> {
  const scope = apiBridge.businessId
  if (!scope) return 0
  const removed = await withLock(rejectedLockKey(scope), async () => {
    const count = (await readRejectedCore(scope)).length
    if (count > 0) await clearRejectedCore(scope)
    return count
  })
  if (removed > 0) notifyOutboxChanged()
  return removed
}

/** Pull changes after the stored cursor (used to refresh data when back online). */
export async function pullServerChanges(apply: (changes: unknown[]) => Promise<void> | void): Promise<number> {
  const scope = apiBridge.businessId
  if (!scope) return 0
  const outbox = await getOutbox(scope)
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
