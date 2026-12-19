-- Lines of an issued document are immutable, like the document itself.
-- Draft documents can still be edited before issue; purge mode (account deletion / demo reset) still works.

CREATE OR REPLACE FUNCTION managie_guard_document_lines() RETURNS trigger AS $$
DECLARE
  parent_status text;
  v_business uuid;
  v_document uuid;
BEGIN
  IF current_setting('app.allow_purge', true) = 'on' THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'DELETE' THEN
    v_business := OLD.business_id;
    v_document := OLD.document_id;
  ELSE
    v_business := NEW.business_id;
    v_document := NEW.document_id;
  END IF;
  SELECT status INTO parent_status
  FROM documents
  WHERE business_id = v_business AND id = v_document;
  IF parent_status = 'issued' THEN
    RAISE EXCEPTION 'lines of an issued document are immutable' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS document_lines_immutable ON document_lines;
CREATE TRIGGER document_lines_immutable
  BEFORE INSERT OR UPDATE OR DELETE ON document_lines
  FOR EACH ROW EXECUTE FUNCTION managie_guard_document_lines();
