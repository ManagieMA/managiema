/**
 * Offline outbox engine shared by web, desktop and mobile.
 * Commands are idempotent, versioned and stored locally; sync pushes them in batches
 * and pulls ordered per-tenant changes after a cursor.
 */

export interface OutboxCommand {
  id: string
  commandType: string
  createdAt: string
  payload: unknown
}

export interface SyncChange {
  seq: number
  at: string
  entity: string
  entityId: string | null
  op: string
  payload: unknown
}

export interface OutboxStorage {
  list(): Promise<OutboxCommand[]>
  add(command: OutboxCommand): Promise<void>
  remove(ids: string[]): Promise<void>
  getCursor(): Promise<number>
  setCursor(cursor: number): Promise<void>
  clear(): Promise<void>
}

export class MemoryOutbox implements OutboxStorage {
  private commands: OutboxCommand[] = []
  private cursor = 0

  async list(): Promise<OutboxCommand[]> {
    return [...this.commands]
  }
  async add(command: OutboxCommand): Promise<void> {
    if (!this.commands.some((c) => c.id === command.id)) this.commands.push(command)
  }
  async remove(ids: string[]): Promise<void> {
    const set = new Set(ids)
    this.commands = this.commands.filter((c) => !set.has(c.id))
  }
  async getCursor(): Promise<number> {
    return this.cursor
  }
  async setCursor(cursor: number): Promise<void> {
    this.cursor = cursor
  }
  async clear(): Promise<void> {
    this.commands = []
    this.cursor = 0
  }
}

function openDb(name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains('outbox')) db.createObjectStore('outbox', { keyPath: 'id' })
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta')
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('indexedDB open failed'))
  })
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('indexedDB transaction failed'))
    tx.onabort = () => reject(tx.error ?? new Error('indexedDB transaction aborted'))
  })
}

function reqResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('indexedDB request failed'))
  })
}

/** Durable outbox for browsers (IndexedDB). */
export class IndexedDbOutbox implements OutboxStorage {
  private dbPromise: Promise<IDBDatabase> | null = null

  constructor(private readonly name = 'managie-outbox') {}

  private db(): Promise<IDBDatabase> {
    this.dbPromise ??= openDb(this.name)
    return this.dbPromise
  }

  async list(): Promise<OutboxCommand[]> {
    const db = await this.db()
    const tx = db.transaction('outbox', 'readonly')
    const rows = await reqResult(tx.objectStore('outbox').getAll() as IDBRequest<OutboxCommand[]>)
    return rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  }

  async add(command: OutboxCommand): Promise<void> {
    const db = await this.db()
    const tx = db.transaction('outbox', 'readwrite')
    tx.objectStore('outbox').put(command)
    await txDone(tx)
  }

  async remove(ids: string[]): Promise<void> {
    const db = await this.db()
    const tx = db.transaction('outbox', 'readwrite')
    for (const id of ids) tx.objectStore('outbox').delete(id)
    await txDone(tx)
  }

  async getCursor(): Promise<number> {
    const db = await this.db()
    const tx = db.transaction('meta', 'readonly')
    const value = await reqResult(tx.objectStore('meta').get('cursor') as IDBRequest<number | undefined>)
    return typeof value === 'number' ? value : 0
  }

  async setCursor(cursor: number): Promise<void> {
    const db = await this.db()
    const tx = db.transaction('meta', 'readwrite')
    tx.objectStore('meta').put(cursor, 'cursor')
    await txDone(tx)
  }

  async clear(): Promise<void> {
    const db = await this.db()
    const tx = db.transaction(['outbox', 'meta'], 'readwrite')
    tx.objectStore('outbox').clear()
    tx.objectStore('meta').clear()
    await txDone(tx)
  }
}

export type SyncOutcome =
  | { id: string; status: 'applied'; entityId?: string | null }
  | { id: string; status: 'duplicate'; entityId?: string | null }
  | { id: string; status: 'rejected'; code: string; message: string }

export interface PushResult {
  applied: number
  duplicates: number
  rejected: { id: string; code: string; message: string }[]
  /** Commands that should stay in the outbox (transient failures). */
  retry: string[]
}

export interface PushOptions {
  /** Keep rejected commands in the outbox so no sale is ever silently lost. */
  retainRejected?: boolean
}

/** Push all queued commands in batches. Rejected commands are reported; by default they are dropped. */
export async function pushOutbox(
  outbox: OutboxStorage,
  push: (commands: OutboxCommand[]) => Promise<{ results: SyncOutcome[] }>,
  batchSize = 50,
  options: PushOptions = {},
): Promise<PushResult> {
  const result: PushResult = { applied: 0, duplicates: 0, rejected: [], retry: [] }
  const pending = await outbox.list()
  for (let i = 0; i < pending.length; i += batchSize) {
    const batch = pending.slice(i, i + batchSize)
    try {
      const response = await push(batch)
      const done: string[] = []
      for (const item of response.results) {
        if (item.status === 'applied') {
          result.applied += 1
          done.push(item.id)
        } else if (item.status === 'duplicate') {
          result.duplicates += 1
          done.push(item.id)
        } else {
          result.rejected.push({ id: item.id, code: item.code, message: item.message })
          if (!options.retainRejected) done.push(item.id)
        }
      }
      await outbox.remove(done)
    } catch {
      result.retry.push(...batch.map((c) => c.id))
    }
  }
  return result
}

/** Pull changes after the stored cursor and persist the new cursor. */
export async function pullChanges(
  outbox: OutboxStorage,
  pull: (cursor: number) => Promise<{ cursor: number; changes: SyncChange[] }>,
  apply: (changes: SyncChange[]) => Promise<void> | void,
): Promise<SyncChange[]> {
  const cursor = await outbox.getCursor()
  const response = await pull(cursor)
  if (response.changes.length > 0) {
    await apply(response.changes)
    await outbox.setCursor(response.cursor)
  }
  return response.changes
}

/** Build a command with a client-generated UUID (v4 fallback when v7 is unavailable). */
export function createCommand(commandType: string, payload: unknown): OutboxCommand {
  const id = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `cmd-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`
  return { id, commandType, createdAt: new Date().toISOString(), payload }
}
