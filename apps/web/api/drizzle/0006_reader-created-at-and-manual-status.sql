-- Earlier versions resumed sessions by changing last_opened_at. Do not silently
-- discard that history or rewrite created_at. Preserve/export divergent values
-- and obtain explicit migration approval before removing this review gate.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM reader_sessions WHERE last_opened_at IS DISTINCT FROM created_at) THEN
    RAISE EXCEPTION 'Reader timestamp migration requires preservation/review of last_opened_at values differing from created_at before approved removal';
  END IF;
END $$;
--> statement-breakpoint
DROP INDEX "reader_session_status_idx";--> statement-breakpoint
DROP INDEX "reader_session_recent_idx";--> statement-breakpoint
DROP INDEX "reader_session_resource_recent_idx";--> statement-breakpoint
CREATE INDEX "reader_session_recent_idx" ON "reader_sessions" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "reader_session_resource_recent_idx" ON "reader_sessions" USING btree ("resource_id","user_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "reader_sessions" DROP COLUMN "last_opened_at";
