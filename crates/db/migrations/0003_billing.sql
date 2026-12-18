-- Billing schema for managie.ma (platform-level subscriptions, prepaid periods).
-- Billing tables are intentionally NOT tenant-RLS tables: the API checks the
-- tenant from the session for every customer call, and platform admins manage
-- cross-tenant views. The API never exposes another business's rows.

CREATE TABLE billing_plans (
  id text PRIMARY KEY,
  name text NOT NULL,
  name_ar text,
  description text,
  price_cents bigint NOT NULL CHECK (price_cents >= 0),
  currency text NOT NULL DEFAULT 'MAD',
  period_months int NOT NULL DEFAULT 1 CHECK (period_months BETWEEN 1 AND 36),
  active boolean NOT NULL DEFAULT true,
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Seed plans from config/site.json (owner-supplied prices, TTC in centimes).
INSERT INTO billing_plans (id, name, name_ar, price_cents, period_months, sort_order) VALUES
  ('essentiel', 'Essentiel', 'الأساسي', 0, 1, 1),
  ('pro', 'Pro', 'برو', 29900, 1, 2),
  ('business', 'Business', 'بيزنس', 79900, 1, 3)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE billing_subscriptions (
  business_id uuid PRIMARY KEY REFERENCES businesses(id) ON DELETE CASCADE,
  plan_id text NOT NULL DEFAULT 'essentiel' REFERENCES billing_plans(id),
  paid_through date,
  trial_started_on date NOT NULL DEFAULT CURRENT_DATE,
  trial_ends date,
  note text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE billing_counters (
  year int PRIMARY KEY,
  last_number bigint NOT NULL DEFAULT 0
);

CREATE TABLE billing_payment_counters (
  year int PRIMARY KEY,
  last_number bigint NOT NULL DEFAULT 0
);

CREATE TABLE billing_invoices (
  id uuid PRIMARY KEY,
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  number text NOT NULL UNIQUE,
  issued_at timestamptz NOT NULL DEFAULT now(),
  plan_id text NOT NULL,
  plan_name text NOT NULL,
  period_months int NOT NULL CHECK (period_months BETWEEN 1 AND 36),
  price_ht bigint NOT NULL CHECK (price_ht >= 0),
  tva_bp int NOT NULL CHECK (tva_bp BETWEEN 0 AND 10000),
  price_tva bigint NOT NULL CHECK (price_tva >= 0),
  price_ttc bigint NOT NULL CHECK (price_ttc >= 0),
  currency text NOT NULL DEFAULT 'MAD',
  seller jsonb NOT NULL DEFAULT '{}'::jsonb,
  buyer jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'issued' CHECK (status IN ('issued', 'paid', 'void')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX billing_invoices_business_idx ON billing_invoices (business_id, issued_at DESC);
CREATE INDEX billing_invoices_status_idx ON billing_invoices (status);

CREATE TABLE billing_payments (
  id uuid PRIMARY KEY,
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  invoice_id uuid NOT NULL REFERENCES billing_invoices(id),
  reference text NOT NULL UNIQUE,
  provider text NOT NULL,
  method text NOT NULL CHECK (method IN ('transfer', 'cash_agency', 'card')),
  amount bigint NOT NULL CHECK (amount > 0),
  currency text NOT NULL DEFAULT 'MAD',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'succeeded', 'failed', 'cancelled', 'partially_refunded', 'refunded')),
  provider_ref text,
  idempotency_key text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  confirmed_by uuid,
  confirmed_at timestamptz
);
CREATE INDEX billing_payments_business_idx ON billing_payments (business_id, created_at DESC);
CREATE INDEX billing_payments_status_idx ON billing_payments (status);

CREATE TABLE billing_refunds (
  id uuid PRIMARY KEY,
  payment_id uuid NOT NULL REFERENCES billing_payments(id),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  amount bigint NOT NULL CHECK (amount > 0),
  reason text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX billing_refunds_payment_idx ON billing_refunds (payment_id);

CREATE TABLE billing_webhook_events (
  id bigserial PRIMARY KEY,
  provider text NOT NULL,
  event_id text NOT NULL,
  event_type text NOT NULL,
  payment_reference text,
  received_at timestamptz NOT NULL DEFAULT now(),
  outcome text NOT NULL,
  payload jsonb NOT NULL,
  UNIQUE (provider, event_id)
);

CREATE TABLE billing_audit (
  id bigserial PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  actor_user_id uuid,
  business_id uuid,
  action text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX billing_audit_business_idx ON billing_audit (business_id, at DESC);

-- Issued billing invoices are immutable: only status may change (issued -> paid/void).
CREATE OR REPLACE FUNCTION managie_guard_billing_invoice() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'billing invoices are immutable' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.number IS DISTINCT FROM OLD.number
     OR NEW.price_ht IS DISTINCT FROM OLD.price_ht
     OR NEW.price_tva IS DISTINCT FROM OLD.price_tva
     OR NEW.price_ttc IS DISTINCT FROM OLD.price_ttc
     OR NEW.tva_bp IS DISTINCT FROM OLD.tva_bp
     OR NEW.business_id IS DISTINCT FROM OLD.business_id
     OR NEW.issued_at IS DISTINCT FROM OLD.issued_at
     OR NEW.seller IS DISTINCT FROM OLD.seller
     OR NEW.buyer IS DISTINCT FROM OLD.buyer
     OR NEW.plan_id IS DISTINCT FROM OLD.plan_id
     OR NEW.period_months IS DISTINCT FROM OLD.period_months THEN
    RAISE EXCEPTION 'billing invoices are immutable' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.status <> 'issued' AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'billing invoice status cannot change after payment or void' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER billing_invoices_immutable
  BEFORE UPDATE OR DELETE ON billing_invoices
  FOR EACH ROW EXECUTE FUNCTION managie_guard_billing_invoice();

CREATE TRIGGER billing_audit_append_only
  BEFORE UPDATE OR DELETE ON billing_audit
  FOR EACH ROW EXECUTE FUNCTION managie_guard_mutation();
