CREATE TABLE IF NOT EXISTS notes (
  id TEXT PRIMARY KEY,
  owner_sub TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  idempotency_key TEXT
);

CREATE INDEX IF NOT EXISTS notes_owner_created
  ON notes(owner_sub, created_at DESC, id DESC);

CREATE UNIQUE INDEX IF NOT EXISTS notes_owner_idempotency
  ON notes(owner_sub, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
