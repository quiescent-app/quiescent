-- Include in a custom Drizzle migration AFTER the generated reader tables.
CREATE FUNCTION reader_resource_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.user_id <> OLD.user_id OR NEW.source_type <> OLD.source_type
     OR NEW.canonical_url IS DISTINCT FROM OLD.canonical_url
     OR NEW.source_domain IS DISTINCT FROM OLD.source_domain
     OR NEW.pdf_object_reference IS DISTINCT FROM OLD.pdf_object_reference THEN
    RAISE EXCEPTION 'Reader resource identity is immutable' USING ERRCODE = '23514';
  END IF;
  IF OLD.status = 'ready' AND NEW.status = 'pending' THEN
    RAISE EXCEPTION 'Ready resource cannot return to pending' USING ERRCODE = '23514';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER reader_resource_guard BEFORE UPDATE ON reader_resources
FOR EACH ROW EXECUTE FUNCTION reader_resource_guard();
--> statement-breakpoint
CREATE FUNCTION reader_resource_suspend() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.deleted_at IS NOT NULL OR NEW.archived_at IS NOT NULL OR NEW.status <> 'ready' THEN
    UPDATE reader_sessions SET status = 'paused', failure_code = NULL, updated_at = now()
    WHERE resource_id = NEW.id AND status = 'active';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER reader_resource_suspend AFTER UPDATE ON reader_resources
FOR EACH ROW EXECUTE FUNCTION reader_resource_suspend();
--> statement-breakpoint
CREATE FUNCTION reader_session_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE resource reader_resources%ROWTYPE;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.user_id <> OLD.user_id OR NEW.resource_id <> OLD.resource_id THEN
      RAISE EXCEPTION 'Reader session identity is immutable' USING ERRCODE = '23514';
    END IF;
    IF NEW.status <> OLD.status AND NOT (
      OLD.status = 'active' OR NEW.status = 'active'
      OR (OLD.status = 'paused' AND NEW.status = 'failed')
    ) THEN
      RAISE EXCEPTION 'Invalid reader session transition' USING ERRCODE = '23514';
    END IF;
  END IF;
  -- Serialize availability checks with resource lifecycle updates.
  SELECT * INTO resource FROM reader_resources
  WHERE id = NEW.resource_id AND user_id = NEW.user_id FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Reader resource not found for owner' USING ERRCODE = '23503';
  END IF;
  IF NEW.status = 'active' AND (resource.deleted_at IS NOT NULL
    OR resource.archived_at IS NOT NULL OR resource.status <> 'ready') THEN
    RAISE EXCEPTION 'Reader resource is not available' USING ERRCODE = '23514';
  END IF;
  IF (resource.source_type = 'url' AND NEW.page_number IS NOT NULL)
    OR (resource.source_type = 'pdf' AND NEW.scroll_offset IS NOT NULL) THEN
    RAISE EXCEPTION 'Position does not match resource source' USING ERRCODE = '23514';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER reader_session_guard BEFORE INSERT OR UPDATE ON reader_sessions
FOR EACH ROW EXECUTE FUNCTION reader_session_guard();
