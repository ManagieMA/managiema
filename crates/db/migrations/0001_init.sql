-- Initial schema for managie.ma. Forward-only migration.
-- Tenant-scoped tables lead every primary key with business_id and have forced RLS.

CREATE TABLE users (
  id uuid PRIMARY KEY,
  email text NOT NULL,
  name text NOT NULL,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE UNIQUE INDEX users_email_lower_idx ON users (lower(email)) WHERE deleted_at IS NULL;

CREATE TABLE businesses (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  legal_form text,
  capital text,
  address text,
  city text,
  ice text,
  if_number text,
  rc text,
  rc_tribunal text,
  patente text,
  cnss text,
  rib text,
  phone text,
  email text,
  subject_to_tva boolean NOT NULL DEFAULT true,
  business_type text NOT NULL DEFAULT 'epicerie',
  modules text[] NOT NULL DEFAULT '{}'::text[],
  allow_negative_stock boolean NOT NULL DEFAULT true,
  default_tax_mode text NOT NULL DEFAULT 'ttc',
  invoice_prefix text NOT NULL DEFAULT 'FA',
  is_demo boolean NOT NULL DEFAULT false,
  demo_reset_on date,
  cell_id text NOT NULL DEFAULT 'cell-1',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE memberships (
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role text NOT NULL,
  pin_hash text,
  pin_failed_attempts int NOT NULL DEFAULT 0,
  pin_locked_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, user_id)
);
CREATE INDEX memberships_user_idx ON memberships (user_id);

CREATE TABLE sessions (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  ip text,
  user_agent text
);
CREATE INDEX sessions_user_idx ON sessions (user_id);

CREATE TABLE refresh_tokens (
  id uuid PRIMARY KEY,
  session_id uuid NOT NULL REFERENCES sessions (id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ---------- Tenant-scoped tables ----------

CREATE TABLE idempotency_keys (
  business_id uuid NOT NULL,
  key text NOT NULL,
  request_hash text NOT NULL,
  status_code int NOT NULL,
  response jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, key)
);

CREATE TABLE categories (
  business_id uuid NOT NULL,
  id uuid NOT NULL,
  name text NOT NULL,
  name_ar text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, id)
);

CREATE TABLE suppliers (
  business_id uuid NOT NULL,
  id uuid NOT NULL,
  name text NOT NULL,
  city text,
  phone text,
  email text,
  ice text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, id)
);

CREATE TABLE customers (
  business_id uuid NOT NULL,
  id uuid NOT NULL,
  name text NOT NULL,
  ice text,
  if_number text,
  rc text,
  address text,
  city text,
  phone text,
  email text,
  credit_limit bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, id)
);

CREATE TABLE tax_rates (
  business_id uuid NOT NULL,
  id text NOT NULL,
  effective_from date NOT NULL,
  label text NOT NULL,
  rate_bp integer NOT NULL CHECK (rate_bp >= 0 AND rate_bp <= 10000),
  effective_to date,
  exempt boolean NOT NULL DEFAULT false,
  PRIMARY KEY (business_id, id, effective_from)
);

CREATE TABLE products (
  business_id uuid NOT NULL,
  id uuid NOT NULL,
  name text NOT NULL,
  name_ar text,
  sku text NOT NULL DEFAULT '',
  barcodes text[] NOT NULL DEFAULT '{}',
  category_id uuid,
  supplier_id uuid,
  unit text NOT NULL DEFAULT 'piece',
  purchase_price bigint NOT NULL DEFAULT 0 CHECK (purchase_price >= 0),
  sell_price bigint NOT NULL DEFAULT 0 CHECK (sell_price >= 0),
  tax_rate_id text NOT NULL DEFAULT 'tva20',
  min_stock_milli bigint NOT NULL DEFAULT 0,
  reorder_qty_milli bigint NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  expiry_date date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, id)
);
CREATE UNIQUE INDEX products_sku_idx ON products (business_id, lower(sku)) WHERE sku <> '';
CREATE INDEX products_barcodes_idx ON products USING gin (barcodes);

CREATE TABLE stock_movements (
  business_id uuid NOT NULL,
  id uuid NOT NULL,
  product_id uuid NOT NULL,
  at timestamptz NOT NULL,
  kind text NOT NULL,
  quantity_milli bigint NOT NULL,
  unit_cost bigint,
  reason text,
  reference text,
  idempotency_key text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, id)
);
CREATE INDEX stock_movements_product_idx ON stock_movements (business_id, product_id, at, id);
CREATE UNIQUE INDEX stock_movements_idem_idx ON stock_movements (business_id, idempotency_key) WHERE idempotency_key IS NOT NULL;

CREATE TABLE cash_sessions (
  business_id uuid NOT NULL,
  id uuid NOT NULL,
  opened_by uuid NOT NULL,
  opened_at timestamptz NOT NULL,
  opening_float bigint NOT NULL DEFAULT 0,
  closed_by uuid,
  closed_at timestamptz,
  counted_cash bigint,
  expected_cash bigint,
  difference bigint,
  status text NOT NULL DEFAULT 'open',
  notes text,
  PRIMARY KEY (business_id, id)
);
CREATE UNIQUE INDEX cash_sessions_one_open_idx ON cash_sessions (business_id) WHERE status = 'open';

CREATE TABLE cash_movements (
  business_id uuid NOT NULL,
  id uuid NOT NULL,
  session_id uuid NOT NULL,
  at timestamptz NOT NULL,
  kind text NOT NULL CHECK (kind IN ('in', 'out')),
  amount bigint NOT NULL CHECK (amount > 0),
  reason text,
  created_by uuid,
  PRIMARY KEY (business_id, id)
);

CREATE TABLE sales (
  business_id uuid NOT NULL,
  id uuid NOT NULL,
  ref text NOT NULL,
  customer_id uuid,
  cash_session_id uuid,
  created_by uuid,
  at timestamptz NOT NULL,
  payment_method text NOT NULL,
  subtotal bigint NOT NULL,
  tax bigint NOT NULL,
  total bigint NOT NULL,
  paid bigint NOT NULL,
  change_due bigint NOT NULL DEFAULT 0,
  note text,
  idempotency_key text,
  PRIMARY KEY (business_id, id)
);
CREATE UNIQUE INDEX sales_ref_idx ON sales (business_id, ref);
CREATE UNIQUE INDEX sales_idem_idx ON sales (business_id, idempotency_key) WHERE idempotency_key IS NOT NULL;

CREATE TABLE sale_lines (
  business_id uuid NOT NULL,
  sale_id uuid NOT NULL,
  id uuid NOT NULL,
  product_id uuid,
  name text NOT NULL,
  quantity_milli bigint NOT NULL,
  unit_price bigint NOT NULL,
  tax_rate_id text NOT NULL,
  tax_bp integer NOT NULL,
  tax_mode text NOT NULL,
  net bigint NOT NULL,
  tax bigint NOT NULL,
  gross bigint NOT NULL,
  PRIMARY KEY (business_id, sale_id, id)
);

CREATE TABLE sale_payments (
  business_id uuid NOT NULL,
  sale_id uuid NOT NULL,
  id uuid NOT NULL,
  method text NOT NULL,
  amount bigint NOT NULL CHECK (amount >= 0),
  PRIMARY KEY (business_id, sale_id, id)
);

CREATE TABLE document_counters (
  business_id uuid NOT NULL,
  doc_type text NOT NULL,
  year integer NOT NULL,
  last_number integer NOT NULL,
  PRIMARY KEY (business_id, doc_type, year)
);

CREATE TABLE documents (
  business_id uuid NOT NULL,
  id uuid NOT NULL,
  doc_type text NOT NULL,
  number text,
  status text NOT NULL DEFAULT 'draft',
  customer_id uuid,
  sale_id uuid,
  parent_id uuid,
  issued_at timestamptz,
  due_date date,
  payment_terms text,
  notes text,
  currency text NOT NULL DEFAULT 'MAD',
  tax_mode text NOT NULL DEFAULT 'ttc',
  seller jsonb NOT NULL DEFAULT '{}'::jsonb,
  buyer jsonb,
  total_net bigint NOT NULL DEFAULT 0,
  total_tax bigint NOT NULL DEFAULT 0,
  total_gross bigint NOT NULL DEFAULT 0,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, id)
);
CREATE UNIQUE INDEX documents_number_idx ON documents (business_id, doc_type, number) WHERE number IS NOT NULL;
CREATE INDEX documents_customer_idx ON documents (business_id, customer_id, status);

CREATE TABLE document_lines (
  business_id uuid NOT NULL,
  document_id uuid NOT NULL,
  id uuid NOT NULL,
  position integer NOT NULL,
  product_id uuid,
  description text NOT NULL,
  quantity_milli bigint NOT NULL,
  unit_price bigint NOT NULL,
  tax_rate_id text NOT NULL,
  tax_bp integer NOT NULL,
  tax_mode text NOT NULL,
  net bigint NOT NULL,
  tax bigint NOT NULL,
  gross bigint NOT NULL,
  PRIMARY KEY (business_id, document_id, id)
);

CREATE TABLE payments (
  business_id uuid NOT NULL,
  id uuid NOT NULL,
  customer_id uuid NOT NULL,
  amount bigint NOT NULL CHECK (amount > 0),
  method text NOT NULL,
  at timestamptz NOT NULL,
  reference text,
  note text,
  created_by uuid,
  idempotency_key text,
  PRIMARY KEY (business_id, id)
);
CREATE UNIQUE INDEX payments_idem_idx ON payments (business_id, idempotency_key) WHERE idempotency_key IS NOT NULL;

CREATE TABLE payment_allocations (
  business_id uuid NOT NULL,
  payment_id uuid NOT NULL,
  document_id uuid NOT NULL,
  amount bigint NOT NULL CHECK (amount > 0),
  PRIMARY KEY (business_id, payment_id, document_id)
);

CREATE TABLE audit_log (
  business_id uuid NOT NULL,
  id bigserial NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  actor_user_id uuid,
  action text NOT NULL,
  entity text NOT NULL,
  entity_id text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  prev_hash text NOT NULL,
  hash text NOT NULL,
  PRIMARY KEY (business_id, id)
);

CREATE TABLE sync_changes (
  business_id uuid NOT NULL,
  seq bigserial NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  entity text NOT NULL,
  entity_id uuid,
  op text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  PRIMARY KEY (business_id, seq)
);
CREATE INDEX sync_changes_business_seq_idx ON sync_changes (business_id, seq);

-- Jobs queue is global (not tenant scoped).
CREATE TABLE jobs (
  id bigserial PRIMARY KEY,
  business_id uuid,
  kind text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  run_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 5,
  status text NOT NULL DEFAULT 'pending',
  locked_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX jobs_pending_idx ON jobs (status, run_at) WHERE status = 'pending';

-- ---------- Integrity triggers ----------

CREATE OR REPLACE FUNCTION managie_guard_mutation() RETURNS trigger AS $$
BEGIN
  IF current_setting('app.allow_purge', true) = 'on' THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;
  IF TG_TABLE_NAME = 'documents' THEN
    IF TG_OP = 'UPDATE' AND OLD.status = 'issued' THEN
      RAISE EXCEPTION 'issued documents are immutable' USING ERRCODE = 'check_violation';
    END IF;
    IF TG_OP = 'DELETE' AND OLD.status = 'issued' THEN
      RAISE EXCEPTION 'issued documents are immutable' USING ERRCODE = 'check_violation';
    END IF;
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'table % is append-only', TG_TABLE_NAME USING ERRCODE = 'check_violation';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER stock_movements_append_only
  BEFORE UPDATE OR DELETE ON stock_movements
  FOR EACH ROW EXECUTE FUNCTION managie_guard_mutation();

CREATE TRIGGER audit_log_append_only
  BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION managie_guard_mutation();

CREATE TRIGGER documents_immutable
  BEFORE UPDATE OR DELETE ON documents
  FOR EACH ROW EXECUTE FUNCTION managie_guard_mutation();

-- ---------- Row Level Security ----------

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'idempotency_keys','categories','suppliers','customers','tax_rates','products',
    'stock_movements','cash_sessions','cash_movements','sales','sale_lines','sale_payments',
    'document_counters','documents','document_lines','payments','payment_allocations',
    'audit_log','sync_changes'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I USING (business_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid) WITH CHECK (business_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid)',
      t
    );
  END LOOP;
END;
$$;
