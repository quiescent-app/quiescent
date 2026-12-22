DROP INDEX "reader_resource_user_status_idx";--> statement-breakpoint
DROP INDEX "reader_session_resource_idx";--> statement-breakpoint
ALTER TABLE "reader_resources" ADD COLUMN "last_accessed_at" timestamp with time zone;--> statement-breakpoint
-- Keep legacy initial progress unknown until reviewed; defaults apply only to new visits.
ALTER TABLE "reader_sessions" ADD COLUMN "initial_progress" integer;--> statement-breakpoint
ALTER TABLE "reader_sessions" ADD COLUMN "ended_at" timestamp with time zone;--> statement-breakpoint
UPDATE reader_resources AS resource
SET last_accessed_at = (
  SELECT session.last_opened_at FROM reader_sessions AS session
  WHERE session.resource_id = resource.id AND session.user_id = resource.user_id
  ORDER BY session.last_opened_at DESC, session.id DESC LIMIT 1
);
--> statement-breakpoint
-- REVIEWED_SESSION_BACKFILLS
-- Before application on historical data, supply evidence-based per-session UPDATEs
-- here for initial_progress and ended_at. Preserve IDs, reading state and all rows.
-- Do not infer end times from the next opening or initial progress from final progress.
-- Unknown or ambiguous records must stop migration until their owner reviews them.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM reader_sessions WHERE initial_progress IS NULL) THEN
    RAISE EXCEPTION 'Reader visit migration requires reviewed initial_progress for all historical sessions';
  END IF;
  IF EXISTS (SELECT 1 FROM reader_sessions WHERE ended_at IS NULL GROUP BY resource_id HAVING count(*) > 1) THEN
    RAISE EXCEPTION 'Reader visit migration requires reviewed end times before enforcing one ongoing visit';
  END IF;
  IF EXISTS (SELECT 1 FROM reader_sessions WHERE initial_progress NOT BETWEEN 0 AND 100 OR ended_at < created_at) THEN
    RAISE EXCEPTION 'Reviewed Reader history violates progress or visit time bounds';
  END IF;
END $$;
--> statement-breakpoint
ALTER TABLE "reader_sessions" ALTER COLUMN "initial_progress" SET DEFAULT 0;--> statement-breakpoint
ALTER TABLE "reader_sessions" ALTER COLUMN "initial_progress" SET NOT NULL;--> statement-breakpoint
CREATE INDEX "reader_resource_user_status_recent_idx" ON "reader_resources" USING btree ("user_id","status","last_accessed_at" DESC NULLS LAST,"created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "reader_session_resource_recent_idx" ON "reader_sessions" USING btree ("resource_id","user_id","last_opened_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "reader_session_ongoing_unique" ON "reader_sessions" USING btree ("resource_id") WHERE "reader_sessions"."ended_at" IS NULL;--> statement-breakpoint
ALTER TABLE "reader_sessions" ADD CONSTRAINT "reader_session_initial_progress_check" CHECK ("reader_sessions"."initial_progress" BETWEEN 0 AND 100);--> statement-breakpoint
ALTER TABLE "reader_sessions" ADD CONSTRAINT "reader_session_end_check" CHECK ("reader_sessions"."ended_at" IS NULL OR "reader_sessions"."ended_at" >= "reader_sessions"."created_at");
