import AsyncStorage from '@react-native-async-storage/async-storage'
import { unwrap } from '@managie/api-client'
import { createCommand, pushOutbox, type OutboxCommand, type OutboxStorage, type PushResult, type SyncOutcome } from '@managie/sync'
import { api, apiBridge } from './api'

const OUTBOX_PREFIX = 'managie.mobile.outbox.'
const CURSOR_PREFIX = 'managie.mobile.outbox.cursor.'
const REJECTED_PREFIX = 'managie.mobile.outbox.rejected.'
const HELD_TICKETS_PREFIX = 'managie.mobile.heldTickets.'
const PRINTER_KEY = 'managie.mobile.printer'

export interface RejectedCommand {
  id: string
  commandType: string
  code: string
  message: string
  rejectedAt: string
  command: OutboxCommand
}

type Listener = () => void
const changeListeners = new Set<Listener>()
const flushListeners = new Set<Listener>()

export function subscribeOutbox(listener: Listener): () => void {
  changeListeners.add(listener)
  return () => {
    changeListeners.delete(listener)
  }
}

export function subscribeFlushRequests(listener: Listener): () => void {
  flushListeners.add(listener)
  return () => {
    flushListeners.delete(listener)
  }
}

export function notifyOutboxChange(): void {
  for (const listener of [...changeListeners]) {
    try {
      listener()
    } catch {
      // UI listeners must never break outbox persistence.
    }
  }
}

/** Ask the mounted outbox coordinator to flush the active business outbox. */
export function requestOutboxFlush(): void {
  for (const listener of [...flushListeners]) {
    try {
      listener()
    } catch {
      // ignore listener failures
    }
  }
}

// Serialize all read-modify-write operations per business to avoid lost concurrent writes.
const locks = new Map<string, Promise<void>>()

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

function resolveBusinessId(businessId?: string | null): string | null {
  return businessId ?? apiBridge.businessId
}

function outboxKey(businessId: string): string {
  return `${OUTBOX_PREFIX}${businessId}`
}

function cursorKey(businessId: string): string {
  return `${CURSOR_PREFIX}${businessId}`
}

function rejectedKey(businessId: string): string {
  return `${REJECTED_PREFIX}${businessId}`
}

export function heldTicketsKey(businessId: string): string {
  return `${HELD_TICKETS_PREFIX}${businessId}`
}

function storageLockKey(businessId: string): string {
  return `outbox:${businessId}`
}

async function readCommands(businessId: string): Promise<OutboxCommand[]> {
  try {
    const raw = await AsyncStorage.getItem(outboxKey(businessId))
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as OutboxCommand[]) : []
  } catch {
    return []
  }
}

async function writeCommands(businessId: string, commands: OutboxCommand[]): Promise<void> {
  await AsyncStorage.setItem(outboxKey(businessId), JSON.stringify(commands))
}

async function readRejected(businessId: string): Promise<RejectedCommand[]> {
  try {
    const raw = await AsyncStorage.getItem(rejectedKey(businessId))
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as RejectedCommand[]) : []
  } catch {
    return []
  }
}

async function writeRejected(businessId: string, rejected: RejectedCommand[]): Promise<void> {
  await AsyncStorage.setItem(rejectedKey(businessId), JSON.stringify(rejected))
}

/** Durable outbox backed by AsyncStorage on mobile (works in Expo web and native), namespaced per business. */
export class AsyncStorageOutbox implements OutboxStorage {
  constructor(private readonly businessIdSource: string | null | (() => string | null)) {}

  private resolveId(): string | null {
    return typeof this.businessIdSource === 'function' ? this.businessIdSource() : this.businessIdSource
  }

  private requireId(): string {
    const id = this.resolveId()
    if (!id) throw new Error('No active business for outbox')
    return id
  }

  async list(): Promise<OutboxCommand[]> {
    const id = this.resolveId()
    if (!id) return []
    return withLock(storageLockKey(id), async () => {
      const commands = await readCommands(id)
      return commands.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    })
  }

  async add(command: OutboxCommand): Promise<void> {
    const id = this.requireId()
    await withLock(storageLockKey(id), async () => {
      const commands = await readCommands(id)
      if (!commands.some((item) => item.id === command.id)) {
        commands.push(command)
        await writeCommands(id, commands)
      }
    })
    notifyOutboxChange()
  }

  async remove(ids: string[]): Promise<void> {
    const id = this.requireId()
    if (ids.length === 0) return
    const remove = new Set(ids)
    await withLock(storageLockKey(id), async () => {
      const commands = await readCommands(id)
      const next = commands.filter((item) => !remove.has(item.id))
      if (next.length !== commands.length) await writeCommands(id, next)
    })
    notifyOutboxChange()
  }

  async getCursor(): Promise<number> {
    const id = this.resolveId()
    if (!id) return 0
    return withLock(storageLockKey(id), async () => {
      try {
        const raw = await AsyncStorage.getItem(cursorKey(id))
        const value = raw === null ? 0 : Number(raw)
        return Number.isFinite(value) ? value : 0
      } catch {
        return 0
      }
    })
  }

  async setCursor(cursor: number): Promise<void> {
    const id = this.requireId()
    await withLock(storageLockKey(id), async () => {
      await AsyncStorage.setItem(cursorKey(id), String(cursor))
    })
  }

  async clear(): Promise<void> {
    const id = this.resolveId()
    if (!id) return
    await withLock(storageLockKey(id), async () => {
      await AsyncStorage.multiRemove([outboxKey(id), cursorKey(id), rejectedKey(id)])
    })
    notifyOutboxChange()
  }
}

const storageFor = (businessId: string): OutboxStorage => new AsyncStorageOutbox(businessId)

/** Default outbox follows the active business; prefer passing an explicit businessId for queued operations. */
export const outbox = new AsyncStorageOutbox(() => apiBridge.businessId)

export async function queueSale(payload: unknown, businessId?: string | null): Promise<string> {
  const id = resolveBusinessId(businessId)
  if (!id) throw new Error('No active business for queued sale')
  const command = createCommand('sale.create', payload)
  await storageFor(id).add(command)
  return command.id
}

export async function pendingCount(businessId?: string | null): Promise<number> {
  const id = resolveBusinessId(businessId)
  if (!id) return 0
  return (await storageFor(id).list()).length
}

export async function rejectedCommands(businessId?: string | null): Promise<RejectedCommand[]> {
  const id = resolveBusinessId(businessId)
  if (!id) return []
  return withLock(storageLockKey(id), async () => {
    const list = await readRejected(id)
    return list.sort((a, b) => b.rejectedAt.localeCompare(a.rejectedAt))
  })
}

export async function clearOutbox(businessId?: string | null): Promise<void> {
  const id = resolveBusinessId(businessId)
  if (!id) return
  await withLock(storageLockKey(id), async () => {
    await AsyncStorage.multiRemove([outboxKey(id), cursorKey(id), rejectedKey(id)])
  })
  notifyOutboxChange()
}

/** Clear all business-scoped local data (outbox, rejected commands, cursor, held tickets). */
export async function clearTenantLocalData(businessId?: string | null): Promise<void> {
  const id = resolveBusinessId(businessId)
  if (!id) return
  await clearOutbox(id)
  await AsyncStorage.removeItem(heldTicketsKey(id)).catch(() => undefined)
  notifyOutboxChange()
}

/** Move previously rejected commands back into the outbox so they can be retried. */
export async function retryRejected(businessId?: string | null): Promise<number> {
  const id = resolveBusinessId(businessId)
  if (!id) return 0
  const restored = await withLock(storageLockKey(id), async () => {
    const rejected = await readRejected(id)
    if (rejected.length === 0) return 0
    const commands = await readCommands(id)
    const ids = new Set(commands.map((command) => command.id))
    for (const entry of rejected) {
      if (entry.command && !ids.has(entry.command.id)) {
        commands.push(entry.command)
        ids.add(entry.command.id)
      }
    }
    await writeCommands(id, commands)
    await AsyncStorage.removeItem(rejectedKey(id))
    return rejected.length
  })
  if (restored > 0) notifyOutboxChange()
  return restored
}

/** Push all queued commands through /v1/sync/push for one business. Rejected commands are recorded for review/retry. */
export async function flushOutbox(businessId?: string | null): Promise<PushResult> {
  const id = resolveBusinessId(businessId)
  const empty: PushResult = { applied: 0, duplicates: 0, rejected: [], retry: [] }
  if (!id) return empty
  // Never flush business A's queue under business B's X-Business-Id (or after a switch).
  if (apiBridge.businessId !== id) return empty
  const storage = storageFor(id)
  const result = await pushOutbox(storage, async (commands: OutboxCommand[]) => {
    if (apiBridge.businessId !== id) throw new Error('Business changed during sync')
    const response = await api.POST('/v1/sync/push', {
      body: {
        commands: commands.map((command) => ({
          id: command.id,
          command_type: command.commandType,
          created_at: command.createdAt,
          payload: command.payload,
        })),
      },
      headers: { 'X-Business-Id': id },
    })
    const data = unwrap(response)
    const results: SyncOutcome[] = data.results.map((item) => {
      if (item.status === 'applied') return { id: item.id, status: 'applied' }
      if (item.status === 'duplicate') return { id: item.id, status: 'duplicate' }
      return { id: item.id, status: 'rejected', code: item.code, message: item.message }
    })
    const rejectedResults = results.filter((item): item is Extract<SyncOutcome, { status: 'rejected' }> => item.status === 'rejected')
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
      if (entries.length > 0) {
        await withLock(storageLockKey(id), async () => {
          const existing = await readRejected(id)
          const merged = new Map(existing.map((entry) => [entry.id, entry]))
          for (const entry of entries) merged.set(entry.id, entry)
          await writeRejected(id, [...merged.values()])
        })
      }
    }
    return { results }
  })
  if (apiBridge.businessId === id) notifyOutboxChange()
  return result
}

export async function getPrinterTarget(): Promise<string> {
  try {
    return (await AsyncStorage.getItem(PRINTER_KEY)) ?? ''
  } catch {
    return ''
  }
}

export async function setPrinterTarget(value: string): Promise<void> {
  const trimmed = value.trim()
  if (trimmed) await AsyncStorage.setItem(PRINTER_KEY, trimmed)
  else await AsyncStorage.removeItem(PRINTER_KEY)
}
