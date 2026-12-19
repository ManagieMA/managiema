-- Sales, sale lines and sale tenders are append-only once written: corrections go through
-- credit notes or new sales. Purge mode (account deletion / demo reset) still works.

CREATE OR REPLACE FUNCTION managie_guard_sales_append_only() RETURNS trigger AS $$
BEGIN
  IF current_setting('app.allow_purge', true) = 'on' THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = 'check_violation';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS sales_append_only ON sales;
CREATE TRIGGER sales_append_only
  BEFORE UPDATE OR DELETE ON sales
  FOR EACH ROW EXECUTE FUNCTION managie_guard_sales_append_only();

DROP TRIGGER IF EXISTS sale_lines_append_only ON sale_lines;
CREATE TRIGGER sale_lines_append_only
  BEFORE UPDATE OR DELETE ON sale_lines
  FOR EACH ROW EXECUTE FUNCTION managie_guard_sales_append_only();

DROP TRIGGER IF EXISTS sale_payments_append_only ON sale_payments;
CREATE TRIGGER sale_payments_append_only
  BEFORE UPDATE OR DELETE ON sale_payments
  FOR EACH ROW EXECUTE FUNCTION managie_guard_sales_append_only();
