import AsyncStorage from '@react-native-async-storage/async-storage'
import { unwrap } from '@managie/api-client'
import { createCommand, pushOutbox, type OutboxCommand, type OutboxStorage, type PushResult, type SyncOutcome } from '@managie/sync'
import { api } from './api'

const OUTBOX_KEY = 'managie.mobile.outbox'
const CURSOR_KEY = 'managie.mobile.outbox.cursor'
const PRINTER_KEY = 'managie.mobile.printer'

/** Durable outbox backed by AsyncStorage on mobile (works in Expo web and native). */
class AsyncStorageOutbox implements OutboxStorage {
  private async read(): Promise<OutboxCommand[]> {
    try {
      const raw = await AsyncStorage.getItem(OUTBOX_KEY)
      if (!raw) return []
      const parsed: unknown = JSON.parse(raw)
      return Array.isArray(parsed) ? (parsed as OutboxCommand[]) : []
    } catch {
      return []
    }
  }

  private async write(commands: OutboxCommand[]): Promise<void> {
    await AsyncStorage.setItem(OUTBOX_KEY, JSON.stringify(commands))
  }

  async list(): Promise<OutboxCommand[]> {
    const commands = await this.read()
    return commands.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  }

  async add(command: OutboxCommand): Promise<void> {
    const commands = await this.read()
    if (!commands.some((item) => item.id === command.id)) {
      commands.push(command)
      await this.write(commands)
    }
  }

  async remove(ids: string[]): Promise<void> {
    const remove = new Set(ids)
    const commands = await this.read()
    await this.write(commands.filter((item) => !remove.has(item.id)))
  }

  async getCursor(): Promise<number> {
    try {
      const raw = await AsyncStorage.getItem(CURSOR_KEY)
      const value = raw === null ? 0 : Number(raw)
      return Number.isFinite(value) ? value : 0
    } catch {
      return 0
    }
  }

  async setCursor(cursor: number): Promise<void> {
    await AsyncStorage.setItem(CURSOR_KEY, String(cursor))
  }

  async clear(): Promise<void> {
    await AsyncStorage.multiRemove([OUTBOX_KEY, CURSOR_KEY])
  }
}

export const outbox = new AsyncStorageOutbox()

export async function queueSale(payload: unknown): Promise<string> {
  const command = createCommand('sale.create', payload)
  await outbox.add(command)
  return command.id
}

export async function pendingCount(): Promise<number> {
  return (await outbox.list()).length
}

export async function clearOutbox(): Promise<void> {
  await outbox.clear()
}

/** Push all queued commands through /v1/sync/push. Rejected commands are dropped and reported. */
export async function flushOutbox(): Promise<PushResult> {
  return pushOutbox(outbox, async (commands: OutboxCommand[]) => {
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
