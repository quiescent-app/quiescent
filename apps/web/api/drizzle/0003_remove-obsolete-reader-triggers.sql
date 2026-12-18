-- Forward cleanup only. Preserve historical migrations; do not reinstall guards.
DROP TRIGGER IF EXISTS reader_resource_guard ON reader_resources;
--> statement-breakpoint
DROP TRIGGER IF EXISTS reader_resource_suspend ON reader_resources;
--> statement-breakpoint
DROP TRIGGER IF EXISTS reader_session_guard ON reader_sessions;
--> statement-breakpoint
DROP TRIGGER IF EXISTS browser_session_guard ON browser_sessions;
--> statement-breakpoint
DROP FUNCTION IF EXISTS reader_resource_guard();
--> statement-breakpoint
DROP FUNCTION IF EXISTS reader_resource_suspend();
--> statement-breakpoint
DROP FUNCTION IF EXISTS reader_session_guard();
--> statement-breakpoint
DROP FUNCTION IF EXISTS browser_session_guard();
