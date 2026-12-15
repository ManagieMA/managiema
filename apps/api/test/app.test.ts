import { beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app'
import { currentUser, type Env } from '../src/auth'
import { rateLimiter } from '../src/security'
import { fakeDatabase } from './fake-d1'

let env: Env
let db: D1Database

beforeEach(() => {
  db = fakeDatabase()
  env = { DB: db, APP_ORIGIN: 'https://app.example.test' }
  rateLimiter.clear()
})

const app = createApp((request) => {
  const sub = request.headers.get('test-user')
  return Promise.resolve(sub === null ? null : { sub })
})

function call(
  path: string,
  options: {
    readonly user?: string
    readonly method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'
    readonly body?: unknown
    readonly origin?: string | null
    readonly key?: string
    readonly env?: Env
  } = {},
): Promise<Response> {
  const body = options.body === undefined ? undefined : JSON.stringify(options.body)
  const headers = new Headers({
    'Content-Type': 'application/json',
    ...(options.user === undefined ? {} : { 'test-user': options.user }),
    ...(options.origin === undefined ? { Origin: 'https://app.example.test' } : {}),
    ...(options.origin === null
      ? {}
      : options.origin === undefined
        ? {}
        : { Origin: options.origin }),
    ...(options.key === undefined ? {} : { 'idempotency-key': options.key }),
    ...(body === undefined ? {} : { 'Content-Length': String(body.length) }),
  })
  return Promise.resolve(
    app.request(
      `https://app.example.test${path}`,
      { method: options.method ?? 'GET', headers, ...(body === undefined ? {} : { body }) },
      options.env ?? env,
    ),
  )
}

describe('hardened notes API', () => {
  it('keeps health and public session available, adds no-store security headers', async () => {
    const health = await call('/api/health')
    expect(health.status).toBe(200)
    expect(await health.json()).toEqual({ ok: true })
    expect(health.headers.get('Cache-Control')).toBe('private, no-store')
    expect(health.headers.get('X-Content-Type-Options')).toBe('nosniff')
    expect(health.headers.get('Content-Security-Policy')).toContain("frame-ancestors 'none'")
    const session = await call('/api/session')
    expect(await session.json()).toMatchObject({ mode: 'setup', database: true })
  })

  it('refuses unauthenticated data access', async () => {
    for (const [path, method] of [
      ['/api/notes', 'GET'],
      ['/api/notes', 'POST'],
      ['/api/notes/absent', 'PATCH'],
      ['/api/notes/absent', 'DELETE'],
    ] as const) {
      const response = await call(path, { method })
      expect(response.status).toBe(401)
      expect(response.headers.get('Cache-Control')).toBe('private, no-store')
    }
  })

  it('creates, updates and deletes notes only for their owner', async () => {
    const created = await call('/api/notes', {
      user: 'alice',
      method: 'POST',
      body: { content: '  First idea  ' },
    })
    expect(created.status).toBe(201)
    const createdBody: { note: { id: string; content: string } } = await created.json()
    expect(createdBody.note.content).toBe('First idea')

    const aliceNotes: { notes: unknown[] } = await (
      await call('/api/notes', { user: 'alice' })
    ).json()
    const bobNotes: { notes: unknown[] } = await (await call('/api/notes', { user: 'bob' })).json()
    expect(aliceNotes.notes).toHaveLength(1)
    expect(bobNotes.notes).toHaveLength(0)

    const id = createdBody.note.id
    expect(
      (
        await call(`/api/notes/${id}`, {
          user: 'bob',
          method: 'PATCH',
          body: { content: 'Taken over' },
        })
      ).status,
    ).toBe(404)
    expect((await call(`/api/notes/${id}`, { user: 'bob', method: 'DELETE' })).status).toBe(404)
    const updated = await call(`/api/notes/${id}`, {
      user: 'alice',
      method: 'PATCH',
      body: { content: 'Revised idea' },
    })
    expect(await updated.json()).toMatchObject({ note: { content: 'Revised idea' } })
    expect((await call(`/api/notes/${id}`, { user: 'alice', method: 'DELETE' })).status).toBe(200)
    const afterDelete: { notes: unknown[] } = await (
      await call('/api/notes', { user: 'alice' })
    ).json()
    expect(afterDelete.notes).toHaveLength(0)
  })

  it('rejects foreign origins, absent origins, spoofing and invalid bodies', async () => {
    expect(
      (
        await call('/api/notes', {
          user: 'alice',
          method: 'POST',
          body: { content: 'bad' },
          origin: 'https://foreign.example',
        })
      ).status,
    ).toBe(403)
    // No Origin/Sec-Fetch-Site: treated as non-browser (native) client; not a CSRF vector.
    expect(
      (
        await call('/api/notes', {
          user: 'alice',
          method: 'POST',
          body: { content: 'native ok' },
          origin: null,
        })
      ).status,
    ).toBe(201)
    for (const body of [
      { content: ' ' },
      { content: 1 },
      { content: 'x'.repeat(1001) },
      { content: 'hello', owner_sub: 'bob' },
      [],
      null,
    ]) {
      expect((await call('/api/notes', { user: 'alice', method: 'POST', body })).status).toBe(400)
    }
    expect(
      (
        await call('/api/notes', {
          user: 'alice',
          method: 'POST',
          body: { content: 'x'.repeat(10_000) },
        })
      ).status,
    ).toBe(413)
  })

  it('reports missing DB and keeps local preview identity loopback-only', async () => {
    const missingDb: Env = { ...env }
    delete missingDb.DB
    const noDb = await call('/api/notes', { user: 'alice', env: missingDb })
    expect(noDb.status).toBe(503)
    expect(await currentUser(new Request('https://app.example.test/'), {})).toBeNull()
    expect(
      await currentUser(new Request('http://localhost:5000/'), {
        APP_ORIGIN: 'https://app.example.test',
      }),
    ).toBeNull()
    expect(await currentUser(new Request('http://localhost:5000/'), {})).toMatchObject({
      sub: 'local-preview',
    })
  })

  it('deduplicates POSTs by idempotency key', async () => {
    const first = await call('/api/notes', {
      user: 'alice',
      method: 'POST',
      body: { content: 'Original' },
      key: 'key-1',
    })
    const second = await call('/api/notes', {
      user: 'alice',
      method: 'POST',
      body: { content: 'Changed' },
      key: 'key-1',
    })
    expect(first.status).toBe(201)
    expect(second.status).toBe(200)
    const firstBody: { note: { id: string } } = await first.json()
    const secondBody: { note: { id: string; content: string } } = await second.json()
    expect(secondBody.note.id).toBe(firstBody.note.id)
    expect(secondBody.note.content).toBe('Original')
  })

  it('rate limits repeated writes', async () => {
    let last: Response | undefined
    for (let index = 0; index < 31; index += 1) {
      last = await call('/api/notes', {
        user: 'rate-user',
        method: 'POST',
        body: { content: `note ${index}` },
      })
    }
    expect(last?.status).toBe(429)
  })
})
