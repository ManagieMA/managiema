import { NoteWriteSchema } from '@managie/api-client'
import { Hono, type Handler } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import {
  appOrigin,
  currentUser,
  isLocalPreview,
  isSameOriginRequest,
  type ApiEnv,
  type Env,
  type SessionUser,
} from './auth'
import { ensureSchema, mapNote, type NoteRow } from './db'
import { allowedOrigin, applySecurityHeaders, clientKey, rateLimiter } from './security'

type AppContext = ApiEnv

export type Authenticate = (request: Request, env: Env) => Promise<SessionUser | null>

const safeMethods = new Set(['GET', 'HEAD'])
const idPattern = /^[A-Za-z0-9-]+$/
const idempotencyPattern = /^[A-Za-z0-9._:-]{1,128}$/

/** Tests inject identities; production uses configured auth. */
export function createApp(authenticate: Authenticate = currentUser) {
  const app = new Hono<AppContext>()

  app.use('/api/*', async (c, next) => {
    applySecurityHeaders(c)
    const originHeader = c.req.header('Origin')
    if (originHeader !== undefined && allowedOrigin(c) === null) {
      return c.json({ error: 'Cross-origin request refused.' }, 403)
    }
    await next()
  })

  app.options('/api/*', (c) => {
    const origin = allowedOrigin(c)
    if (origin === null) return c.json({ error: 'Cross-origin request refused.' }, 403)
    c.header('Access-Control-Allow-Origin', origin)
    c.header('Access-Control-Allow-Credentials', 'true')
    c.header('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS')
    c.header('Access-Control-Allow-Headers', 'content-type, idempotency-key')
    c.header('Access-Control-Max-Age', '600')
    return new Response(null, { status: 204 })
  })

  app.use(
    '/api/*',
    bodyLimit({
      maxSize: 8 * 1024,
      onError: (c) => c.json({ error: 'Request is too large.' }, 413),
    }),
  )

  app.get('/api/health', (c) => c.json({ ok: true }))

  app.get('/api/session', async (c) => {
    const mode = isLocalPreview(c.req.raw, c.env)
      ? 'local'
      : c.env.API_BEARER_TOKEN !== undefined
        ? 'token'
        : 'setup'
    return c.json({
      user: await authenticate(c.req.raw, c.env),
      mode,
      database: c.env.DB !== undefined,
    })
  })

  app.use('/api/notes/*', async (c, next) => {
    const user = await authenticate(c.req.raw, c.env)
    if (user === null) return c.json({ error: 'Sign in required.' }, 401)
    if (!safeMethods.has(c.req.method)) {
      const origin = appOrigin(c.req.raw, c.env)
      const originHeader = c.req.header('Origin')
      const secFetchSite = c.req.header('Sec-Fetch-Site')
      // Browser requests carry Origin or Sec-Fetch-Site; enforce same-origin.
      // Native/non-browser clients typically send neither; they are not CSRF vectors.
      const browserRequest = originHeader !== undefined || secFetchSite !== undefined
      if (origin === null || (browserRequest && !isSameOriginRequest(c.req.raw, origin))) {
        return c.json({ error: 'Cross-origin request refused.' }, 403)
      }
      if (!rateLimiter.allow(`write:${clientKey(c.req.raw)}:${user.sub}`, 30, 60_000)) {
        return c.json({ error: 'Too many requests. Try again shortly.' }, 429)
      }
    } else if (!rateLimiter.allow(`read:${clientKey(c.req.raw)}:${user.sub}`, 120, 60_000)) {
      return c.json({ error: 'Too many requests. Try again shortly.' }, 429)
    }
    const db = c.env.DB
    if (db === undefined) {
      return c.json({ error: 'This app is still being set up. Please try again later.' }, 503)
    }
    await ensureSchema(db)
    c.set('user', user)
    c.set('db', db)
    await next()
  })

  app.get('/api/notes', async (c) => {
    const result = await c
      .get('db')
      .prepare(
        'SELECT id, content, created_at, updated_at, idempotency_key FROM notes WHERE owner_sub = ? ORDER BY created_at DESC, id DESC LIMIT 100',
      )
      .bind(c.get('user').sub)
      .all<NoteRow>()
    return c.json({ notes: result.results.map(mapNote) })
  })

  const saveNote: Handler<AppContext> = async (c) => {
    const id = c.req.param('id')
    const contentType = c.req.header('content-type') ?? ''
    if (!contentType.startsWith('application/json')) {
      return c.json({ error: 'Expected a JSON request body.' }, 400)
    }
    const raw: unknown = await c.req.json().catch(() => null)
    const parsed = NoteWriteSchema.safeParse(raw)
    if (!parsed.success) {
      return c.json({ error: 'Write a note between 1 and 1000 characters.' }, 400)
    }
    const content = parsed.data.content
    const keyHeader = c.req.header('idempotency-key')
    const key = keyHeader !== undefined && idempotencyPattern.test(keyHeader) ? keyHeader : null
    const now = Date.now()
    const db = c.get('db')
    const owner = c.get('user').sub

    if (id !== undefined) {
      if (!idPattern.test(id)) return c.json({ error: 'Invalid note id.' }, 400)
      const existing = await db
        .prepare(
          'SELECT id, content, created_at, updated_at, idempotency_key FROM notes WHERE id = ? AND owner_sub = ?',
        )
        .bind(id, owner)
        .first<NoteRow>()
      if (existing === null) return c.json({ error: 'Note not found.' }, 404)
      if (key !== null && existing.idempotency_key === key) {
        return c.json({ note: mapNote(existing) })
      }
      const row = await db
        .prepare(
          'UPDATE notes SET content = ?, updated_at = ?, idempotency_key = ? WHERE id = ? AND owner_sub = ? RETURNING id, content, created_at, updated_at, idempotency_key',
        )
        .bind(content, now, key, id, owner)
        .first<NoteRow>()
      return row === null
        ? c.json({ error: 'Note not found.' }, 404)
        : c.json({ note: mapNote(row) })
    }

    if (key !== null) {
      const existing = await db
        .prepare(
          'SELECT id, content, created_at, updated_at, idempotency_key FROM notes WHERE owner_sub = ? AND idempotency_key = ?',
        )
        .bind(owner, key)
        .first<NoteRow>()
      if (existing !== null) return c.json({ note: mapNote(existing) })
    }

    const note = { id: crypto.randomUUID(), content, createdAt: now, updatedAt: now }
    try {
      await db
        .prepare(
          'INSERT INTO notes (id, owner_sub, content, created_at, updated_at, idempotency_key) VALUES (?, ?, ?, ?, ?, ?)',
        )
        .bind(note.id, owner, content, now, now, key)
        .run()
    } catch {
      if (key === null) return c.json({ error: 'Something went wrong. Please try again.' }, 500)
      const existing = await db
        .prepare(
          'SELECT id, content, created_at, updated_at, idempotency_key FROM notes WHERE owner_sub = ? AND idempotency_key = ?',
        )
        .bind(owner, key)
        .first<NoteRow>()
      if (existing === null)
        return c.json({ error: 'Something went wrong. Please try again.' }, 500)
      return c.json({ note: mapNote(existing) })
    }
    return c.json({ note }, 201)
  }

  app.post('/api/notes', saveNote)
  app.patch('/api/notes/:id', saveNote)

  app.delete('/api/notes/:id', async (c) => {
    const id = c.req.param('id')
    if (!idPattern.test(id)) return c.json({ error: 'Invalid note id.' }, 400)
    const removed = await c
      .get('db')
      .prepare('DELETE FROM notes WHERE id = ? AND owner_sub = ? RETURNING id')
      .bind(id, c.get('user').sub)
      .first()
    return removed === null ? c.json({ error: 'Note not found.' }, 404) : c.json({ ok: true })
  })

  app.notFound((c) => c.json({ error: 'Endpoint not found.' }, 404))
  app.onError((_error, c) => c.json({ error: 'Something went wrong. Please try again.' }, 500))
  return app
}
