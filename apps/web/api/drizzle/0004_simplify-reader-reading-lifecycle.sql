ALTER TABLE "reader_resources" DROP CONSTRAINT "reader_resource_status_check";--> statement-breakpoint
ALTER TABLE "reader_resources" DROP CONSTRAINT "reader_resource_source_check";--> statement-breakpoint
DROP INDEX "reader_resource_user_state_idx";--> statement-breakpoint
DROP INDEX "reader_user_url_unique";--> statement-breakpoint
ALTER TABLE "reader_resources" ALTER COLUMN "status" SET DEFAULT 'not_started';--> statement-breakpoint
CREATE INDEX "reader_resource_user_status_idx" ON "reader_resources" USING btree ("user_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "reader_user_url_unique" ON "reader_resources" USING btree ("user_id","canonical_url");--> statement-breakpoint
ALTER TABLE "reader_resources" DROP COLUMN "archived_at";--> statement-breakpoint
ALTER TABLE "reader_resources" DROP COLUMN "deleted_at";--> statement-breakpoint
-- Technical status is not reading status. Recover reading state from the latest
-- opened session; resources without sessions and PDF placeholders stay unstarted.
UPDATE reader_resources AS resource
SET status = CASE
  WHEN source_type = 'pdf' THEN 'not_started'
  ELSE COALESCE((
    SELECT CASE WHEN session.status = 'completed' THEN 'finished' ELSE 'reading' END
    FROM reader_sessions AS session
    WHERE session.resource_id = resource.id AND session.user_id = resource.user_id
    ORDER BY session.last_opened_at DESC, session.id DESC
    LIMIT 1
  ), 'not_started')
END;
--> statement-breakpoint
ALTER TABLE "reader_resources" ADD CONSTRAINT "reader_resource_status_check" CHECK ("reader_resources"."status" IN ('not_started','reading','finished'));--> statement-breakpoint
ALTER TABLE "reader_resources" ADD CONSTRAINT "reader_resource_source_check" CHECK ((
    "reader_resources"."source_type" = 'url' AND "reader_resources"."canonical_url" IS NOT NULL AND
    "reader_resources"."canonical_url" ~ '^https?://[^/@?#[:space:]]+/[^#[:space:]]*$' AND
    "reader_resources"."source_domain" IS NOT NULL AND length(trim("reader_resources"."source_domain")) > 0 AND
    "reader_resources"."pdf_object_reference" IS NULL
  ) OR (
    "reader_resources"."source_type" = 'pdf' AND "reader_resources"."canonical_url" IS NULL AND "reader_resources"."source_domain" IS NULL AND
    "reader_resources"."pdf_object_reference" IS NULL
  ));
