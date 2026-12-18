-- Reconcile databases that already have folders under the existing membership name.
-- This timestamp follows the deployed folder migration; earlier local migrations may be skipped.
CREATE TABLE IF NOT EXISTS reading_folders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  color text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT folder_owner_unique UNIQUE(id, user_id),
  CONSTRAINT folder_name_check CHECK(char_length(name) BETWEEN 1 AND 40 AND name = btrim(name)),
  CONSTRAINT folder_color_check CHECK(color IN ('harbor','heather','teal','celadon'))
);
--> statement-breakpoint
ALTER TABLE reading_folders ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS folder_name_unique ON reading_folders(user_id, lower(name));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS reading_folder_memberships (
  folder_id uuid NOT NULL,
  resource_id uuid NOT NULL,
  user_id uuid NOT NULL,
  PRIMARY KEY(folder_id, resource_id),
  CONSTRAINT membership_folder_fk FOREIGN KEY(folder_id, user_id) REFERENCES reading_folders(id, user_id) ON DELETE CASCADE,
  CONSTRAINT membership_resource_fk FOREIGN KEY(resource_id, user_id) REFERENCES reader_resources(id, user_id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS membership_resource_idx ON reading_folder_memberships(resource_id, user_id);
--> statement-breakpoint
-- Preserve memberships from any database that applied the earlier local migration.
-- Keep the old table intact; the application uses reading_folder_memberships from now on.
DO $$
BEGIN
  IF to_regclass('public.folder_readings') IS NOT NULL THEN
    INSERT INTO reading_folder_memberships(folder_id, resource_id, user_id)
      SELECT folder_id, resource_id, user_id FROM folder_readings
      ON CONFLICT (folder_id, resource_id) DO NOTHING;
  END IF;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION mutate_reading_folder(owner_id uuid, action text, target_id uuid, folder_name text, folder_color text, selected jsonb)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  selected_ids uuid[] := ARRAY(SELECT DISTINCT value::uuid FROM jsonb_array_elements_text(selected));
  saved_id uuid := target_id;
BEGIN
  PERFORM id FROM users WHERE id = owner_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'Folder or reading not found'); END IF;
  IF action = 'file' THEN
    PERFORM id FROM reader_resources WHERE id = target_id AND user_id = owner_id FOR UPDATE;
    IF NOT FOUND OR (SELECT count(*) FROM reading_folders WHERE user_id = owner_id AND id = ANY(selected_ids)) <> cardinality(selected_ids) THEN
      RETURN jsonb_build_object('error', 'Folder or reading not found');
    END IF;
    IF EXISTS (SELECT 1 FROM reading_folders f WHERE f.id = ANY(selected_ids)
      AND (SELECT count(*) FROM reading_folder_memberships m WHERE m.folder_id = f.id AND m.resource_id <> target_id) >= 20) THEN
      RETURN jsonb_build_object('error', 'Each folder can contain up to 20 readings');
    END IF;
    DELETE FROM reading_folder_memberships WHERE user_id = owner_id AND resource_id = target_id AND NOT (folder_id = ANY(selected_ids));
    INSERT INTO reading_folder_memberships SELECT unnest(selected_ids), target_id, owner_id ON CONFLICT DO NOTHING;
  ELSIF action IN ('create', 'update', 'manage', 'delete') THEN
    IF action <> 'create' THEN
      PERFORM id FROM reading_folders WHERE id = target_id AND user_id = owner_id FOR UPDATE;
      IF NOT FOUND THEN RETURN jsonb_build_object('error', 'Folder or reading not found'); END IF;
    END IF;
    IF action IN ('create', 'manage') THEN
      IF cardinality(selected_ids) > 20 THEN RETURN jsonb_build_object('error', 'Each folder can contain up to 20 readings'); END IF;
      IF (SELECT count(*) FROM reader_resources WHERE user_id = owner_id AND id = ANY(selected_ids)) <> cardinality(selected_ids) THEN
        RETURN jsonb_build_object('error', 'Folder or reading not found');
      END IF;
    END IF;
    IF action IN ('create', 'update') AND folder_name IS NOT NULL AND EXISTS (
      SELECT 1 FROM reading_folders WHERE user_id = owner_id AND lower(name) = lower(folder_name) AND (target_id IS NULL OR id <> target_id)
    ) THEN RETURN jsonb_build_object('error', 'A folder with this name already exists'); END IF;
    IF action = 'create' THEN
      IF (SELECT count(*) FROM reading_folders WHERE user_id = owner_id) >= 20 THEN
        RETURN jsonb_build_object('error', 'You can create up to 20 folders');
      END IF;
      INSERT INTO reading_folders(user_id, name, color) VALUES(owner_id, folder_name, folder_color) RETURNING id INTO saved_id;
    ELSIF action = 'update' THEN
      UPDATE reading_folders SET name = coalesce(folder_name, name), color = coalesce(folder_color, color), updated_at = clock_timestamp() WHERE id = target_id;
    ELSIF action = 'delete' THEN
      DELETE FROM reading_folders WHERE id = target_id;
    END IF;
    IF action IN ('create', 'manage') THEN
      DELETE FROM reading_folder_memberships WHERE folder_id = saved_id;
      INSERT INTO reading_folder_memberships SELECT saved_id, unnest(selected_ids), owner_id;
    END IF;
  ELSE
    RAISE EXCEPTION 'Unknown folder action';
  END IF;
  RETURN jsonb_build_object('id', saved_id);
END;
$$;
