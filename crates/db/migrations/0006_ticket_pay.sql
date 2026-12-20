-- Ticket pay-by-QR links, payment attempts, online ticket payments, in-app
-- notifications and business print/payment settings. Forward-only migration.

ALTER TABLE businesses
  ADD COLUMN pay_provider text NOT NULL DEFAULT 'manual'
    CHECK (pay_provider IN ('manual', 'mock')),
  ADD COLUMN print_settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN pay_deadline_days integer NOT NULL DEFAULT 30
    CHECK (pay_deadline_days >= 0 AND pay_deadline_days <= 3650);

-- Global opaque lookup: token hash -> tenant + link. Holds no customer data,
-- no amount and no plaintext token; lets the public pay page resolve a token
-- without knowing the business before entering a tenant transaction.
CREATE TABLE pay_link_tokens (
  token_hash text PRIMARY KEY,
  business_id uuid NOT NULL,
  link_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE ticket_pay_links (
  business_id uuid NOT NULL,
  id uuid NOT NULL,
  sale_id uuid NOT NULL,
  token_hash text NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  PRIMARY KEY (business_id, id),
  UNIQUE (business_id, token_hash)
);
CREATE UNIQUE INDEX ticket_pay_links_active_sale_idx
  ON ticket_pay_links (business_id, sale_id) WHERE status = 'active';

-- Append-only ledger of payments received against a sale ticket (never
-- sale_payments: that table is immutable and feeds cash totals).
CREATE TABLE ticket_payments (
  business_id uuid NOT NULL,
  id uuid NOT NULL,
  sale_id uuid NOT NULL,
  amount bigint NOT NULL CHECK (amount > 0),
  method text NOT NULL,
  source text NOT NULL CHECK (source IN ('counter', 'online')),
  provider text,
  provider_ref text,
  confirmed_by text NOT NULL CHECK (confirmed_by IN ('gateway', 'owner', 'counter')),
  fee bigint NOT NULL DEFAULT 0 CHECK (fee >= 0),
  net bigint NOT NULL,
  attempt_id uuid,
  at timestamptz NOT NULL,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, id)
);
CREATE INDEX ticket_payments_sale_idx ON ticket_payments (business_id, sale_id, at);

CREATE TABLE payment_attempts (
  business_id uuid NOT NULL,
  id uuid NOT NULL,
  link_id uuid NOT NULL,
  sale_id uuid NOT NULL,
  provider text NOT NULL CHECK (provider IN ('manual', 'mock')),
  amount bigint NOT NULL CHECK (amount > 0),
  status text NOT NULL CHECK (status IN (
    'initiated', 'pending', 'declared', 'paid', 'failed',
    'rejected', 'refund_due', 'cancelled'
  )),
  idempotency_key text,
  provider_ref text,
  declared_ref text,
  proof_mime text,
  proof_data bytea,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz,
  PRIMARY KEY (business_id, id)
);
CREATE UNIQUE INDEX payment_attempts_idem_idx
  ON payment_attempts (business_id, idempotency_key) WHERE idempotency_key IS NOT NULL;

CREATE TABLE notifications (
  business_id uuid NOT NULL,
  id uuid NOT NULL,
  kind text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, id)
);
CREATE INDEX notifications_business_idx ON notifications (business_id, created_at DESC);

CREATE TRIGGER ticket_payments_append_only
  BEFORE UPDATE OR DELETE ON ticket_payments
  FOR EACH ROW EXECUTE FUNCTION managie_guard_mutation();

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['ticket_pay_links', 'ticket_payments', 'payment_attempts', 'notifications']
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
