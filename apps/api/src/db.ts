import { NoteSchema, type Note } from '@managie/api-client'

const schema = [
  `CREATE TABLE IF NOT EXISTS notes (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    idempotency_key TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS notes_owner_created ON notes(owner_sub, created_at DESC, id DESC)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS notes_owner_idempotency
    ON notes(owner_sub, idempotency_key) WHERE idempotency_key IS NOT NULL`,
]

const ready = new WeakMap<D1Database, Promise<void>>()

export function ensureSchema(db: D1Database): Promise<void> {
  let pending = ready.get(db)
  if (pending === undefined) {
    pending = (async () => {
      for (const sql of schema) await db.prepare(sql).run()
      const info = await db.prepare('PRAGMA table_info(notes)').all<{ name: string }>()
      if (!info.results.some((column) => column.name === 'idempotency_key')) {
        await db.prepare('ALTER TABLE notes ADD COLUMN idempotency_key TEXT').run()
      }
    })().catch((error: unknown) => {
      ready.delete(db)
      throw error
    })
    ready.set(db, pending)
  }
  return pending
}

export type NoteRow = {
  id: string
  content: string
  created_at: number
  updated_at: number
  idempotency_key: string | null
}

export function mapNote(row: NoteRow): Note {
  return NoteSchema.parse({
    id: row.id,
    content: row.content,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  })
}
