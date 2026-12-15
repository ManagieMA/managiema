import type { NoteRow } from '../src/db'

type Row = NoteRow & { owner_sub: string }

export class FakeD1 {
  readonly rows = new Map<string, Row>()

  private deleteNote(values: string[]): string | null {
    const [id, owner] = values as [string, string]
    const row = this.rows.get(id)
    if (row === undefined || row.owner_sub !== owner) return null
    this.rows.delete(id)
    return id
  }

  private updateNote(values: string[]): NoteRow | null {
    const [content, updated, key, id, owner] = values as [
      string,
      string,
      string | null,
      string,
      string,
    ]
    const row = this.rows.get(id)
    if (row === undefined || row.owner_sub !== owner) return null
    const updatedRow: Row = { ...row, content, updated_at: Number(updated), idempotency_key: key }
    this.rows.set(id, updatedRow)
    return { ...updatedRow }
  }

  prepare(sql: string) {
    const normalized = sql.replace(/\s+/g, ' ').trim()
    let bindings: string[] = []
    const statement = {
      bind: (...values: string[]) => {
        bindings = values
        return statement
      },
      run: () => {
        if (normalized.startsWith('INSERT INTO notes')) {
          const [id, owner, content, created, updated, key] = bindings as [
            string,
            string,
            string,
            string,
            string,
            string | null,
          ]
          if (this.rows.has(id)) throw new Error('duplicate id')
          this.rows.set(id, {
            id,
            owner_sub: owner,
            content,
            created_at: Number(created),
            updated_at: Number(updated),
            idempotency_key: key ?? null,
          })
        }
        if (normalized.startsWith('UPDATE notes')) {
          this.updateNote(bindings)
        }
        if (normalized.startsWith('DELETE FROM notes')) {
          this.deleteNote(bindings)
        }
        return Promise.resolve({ success: true })
      },
      all: <T>() => {
        if (normalized.startsWith('PRAGMA table_info')) {
          return { results: [{ name: 'idempotency_key' }] as T[] }
        }
        if (
          normalized.startsWith(
            'SELECT id, content, created_at, updated_at, idempotency_key FROM notes',
          )
        ) {
          let rows = [...this.rows.values()]
          if (normalized.includes('WHERE owner_sub = ? AND id = ?')) {
            const [id, owner] = bindings as [string, string]
            rows = rows.filter((row) => row.id === id && row.owner_sub === owner)
          } else if (normalized.includes('WHERE owner_sub = ? AND idempotency_key = ?')) {
            const [owner, key] = bindings as [string, string]
            rows = rows.filter((row) => row.owner_sub === owner && row.idempotency_key === key)
          } else if (normalized.includes('WHERE owner_sub = ?')) {
            const [owner] = bindings as [string]
            rows = rows.filter((row) => row.owner_sub === owner)
          }
          if (normalized.includes('ORDER BY created_at DESC, id DESC')) {
            rows.sort((a, b) => b.created_at - a.created_at || b.id.localeCompare(a.id))
          }
          const limited = normalized.includes('LIMIT 100') ? rows.slice(0, 100) : rows
          return { results: limited.map((row) => ({ ...row }) as T) }
        }
        return { results: [] as T[] }
      },
      first: <T>() => {
        if (normalized.startsWith('DELETE FROM notes')) {
          const id = this.deleteNote(bindings)
          return Promise.resolve(id === null ? null : ({ id } as T))
        }
        if (normalized.startsWith('UPDATE notes')) {
          return Promise.resolve(this.updateNote(bindings) as T | null)
        }
        const result = statement.all<T>()
        return Promise.resolve(result.results[0] ?? null)
      },
    }
    return statement
  }

  batch(statements: readonly unknown[]): Promise<unknown[]> {
    return Promise.all(
      statements.map((statement) => (statement as { run(): Promise<unknown> }).run()),
    )
  }
}

export function fakeDatabase(): D1Database {
  return new FakeD1() as unknown as D1Database
}
