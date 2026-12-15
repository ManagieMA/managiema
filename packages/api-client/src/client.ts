import {
  ErrorResponseSchema,
  NoteDeleteResponseSchema,
  NoteListResponseSchema,
  NoteMutationResponseSchema,
  NoteWriteSchema,
  SessionSchema,
  type Note,
  type NoteWrite,
  type Session,
} from './schemas'

export class ApiClientError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
    this.name = 'ApiClientError'
  }
}

export interface NotesClient {
  session(): Promise<Session>
  list(): Promise<Note[]>
  create(input: NoteWrite): Promise<Note>
  update(id: string, input: NoteWrite): Promise<Note>
  remove(id: string): Promise<void>
}

interface RequestOptions {
  readonly method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'
  readonly body?: unknown
  readonly timeoutMs?: number
  readonly idempotencyKey?: string
}

function isAbsoluteHttpUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:'
  } catch {
    return false
  }
}

export function createNotesClient(baseUrl: string, fetchImpl: typeof fetch = fetch): NotesClient {
  const root = baseUrl.replace(/\/$/, '')
  if (!isAbsoluteHttpUrl(root)) throw new Error('API base URL must be an absolute HTTP(S) URL')

  async function request<T>(
    path: string,
    schema: { parse(value: unknown): T },
    options: RequestOptions = {},
  ): Promise<T> {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 8000)
    try {
      const response = await fetchImpl(`${root}${path}`, {
        method: options.method ?? 'GET',
        headers: {
          ...(options.body === undefined ? {} : { 'content-type': 'application/json' }),
          ...(options.idempotencyKey === undefined
            ? {}
            : { 'idempotency-key': options.idempotencyKey }),
        },
        body: options.body === undefined ? null : JSON.stringify(options.body),
        cache: 'no-store',
        signal: controller.signal,
      })
      const payload: unknown = await response.json().catch(() => null)
      if (!response.ok) {
        const error = ErrorResponseSchema.safeParse(payload)
        throw new ApiClientError(
          error.success ? error.data.error : 'Request failed.',
          response.status,
        )
      }
      return schema.parse(payload)
    } finally {
      clearTimeout(timeout)
    }
  }

  return {
    session: () => request('/api/session', SessionSchema),
    list: async () => (await request('/api/notes', NoteListResponseSchema)).notes,
    create: async (input) => {
      const body = NoteWriteSchema.parse(input)
      return (
        await request('/api/notes', NoteMutationResponseSchema, {
          method: 'POST',
          body,
          idempotencyKey: crypto.randomUUID(),
        })
      ).note
    },
    update: async (id, input) => {
      if (!/^[A-Za-z0-9-]+$/.test(id)) throw new Error('Invalid note id.')
      const body = NoteWriteSchema.parse(input)
      return (
        await request(`/api/notes/${encodeURIComponent(id)}`, NoteMutationResponseSchema, {
          method: 'PATCH',
          body,
          idempotencyKey: crypto.randomUUID(),
        })
      ).note
    },
    remove: async (id) => {
      if (!/^[A-Za-z0-9-]+$/.test(id)) throw new Error('Invalid note id.')
      await request(`/api/notes/${encodeURIComponent(id)}`, NoteDeleteResponseSchema, {
        method: 'DELETE',
      })
    },
  }
}
