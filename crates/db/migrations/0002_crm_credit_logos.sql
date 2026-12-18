-- CRM fields, supplier directory details, credit policy, business logo and
-- payment cash-session linkage. Forward-only migration.

CREATE TABLE business_logos (
  business_id uuid PRIMARY KEY REFERENCES businesses(id) ON DELETE CASCADE,
  mime text NOT NULL,
  data bytea NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE businesses
  ADD COLUMN credit_policy text NOT NULL DEFAULT 'block'
  CHECK (credit_policy IN ('off', 'warn', 'block'));

ALTER TABLE customers
  ADD COLUMN name_ar text,
  ADD COLUMN notes text,
  ADD COLUMN payment_terms_days integer NOT NULL DEFAULT 30
    CHECK (payment_terms_days >= 0 AND payment_terms_days <= 365),
  ADD COLUMN is_active boolean NOT NULL DEFAULT true;

ALTER TABLE suppliers
  ADD COLUMN name_ar text,
  ADD COLUMN address text,
  ADD COLUMN if_number text,
  ADD COLUMN rc text,
  ADD COLUMN patente text,
  ADD COLUMN cnss text,
  ADD COLUMN rib text,
  ADD COLUMN payment_terms_days integer NOT NULL DEFAULT 30
    CHECK (payment_terms_days >= 0 AND payment_terms_days <= 365),
  ADD COLUMN notes text,
  ADD COLUMN is_active boolean NOT NULL DEFAULT true;

ALTER TABLE payments
  ADD COLUMN cash_session_id uuid;

ALTER TABLE business_logos ENABLE ROW LEVEL SECURITY;
ALTER TABLE business_logos FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON business_logos
  USING (business_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (business_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
