CREATE TABLE "articles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"title" text NOT NULL,
	"url" text NOT NULL,
	"domain" text NOT NULL,
	"content" text,
	"reading_progress" integer DEFAULT 0 NOT NULL,
	"last_accessed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "articles_reading_progress_check" CHECK ("articles"."reading_progress" BETWEEN 0 AND 100)
);
--> statement-breakpoint
CREATE TABLE "browser_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"origin" text NOT NULL,
	"status" text DEFAULT 'available' NOT NULL,
	"failure_code" text,
	"last_used_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "browser_session_origin_check" CHECK ("browser_sessions"."origin" ~ '^https?://[^/@?#[:space:]]+$'),
	CONSTRAINT "browser_session_status_check" CHECK ("browser_sessions"."status" IN ('available','expired','failed')),
	CONSTRAINT "browser_session_expiry_check" CHECK ("browser_sessions"."expires_at" IS NULL OR "browser_sessions"."expires_at" > "browser_sessions"."created_at"),
	CONSTRAINT "browser_session_failure_check" CHECK (("browser_sessions"."status" = 'failed' AND "browser_sessions"."failure_code" IS NOT NULL AND "browser_sessions"."failure_code" IN ('unavailable','expired','unsupported')) OR ("browser_sessions"."status" <> 'failed' AND "browser_sessions"."failure_code" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "reader_resources" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"source_type" text NOT NULL,
	"canonical_url" text,
	"pdf_object_reference" text,
	"title" text NOT NULL,
	"source_domain" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reader_resource_owner_unique" UNIQUE("id","user_id"),
	CONSTRAINT "reader_resource_status_check" CHECK ("reader_resources"."status" IN ('pending','ready','failed')),
	CONSTRAINT "reader_resource_title_check" CHECK (length(trim("reader_resources"."title")) > 0),
	CONSTRAINT "reader_resource_source_check" CHECK ((
    "reader_resources"."source_type" = 'url' AND "reader_resources"."canonical_url" ~ '^https?://[^/@[:space:]]+([/?#]|$)' AND "reader_resources"."pdf_object_reference" IS NULL AND "reader_resources"."source_domain" IS NOT NULL AND length("reader_resources"."source_domain") > 0
  ) OR (
    "reader_resources"."source_type" = 'pdf' AND "reader_resources"."canonical_url" IS NULL AND "reader_resources"."source_domain" IS NULL AND "reader_resources"."pdf_object_reference" IS NOT NULL AND length(trim("reader_resources"."pdf_object_reference")) > 0 AND "reader_resources"."pdf_object_reference" !~ '://'
  )),
	CONSTRAINT "reader_url_required_check" CHECK ("reader_resources"."source_type" <> 'url' OR "reader_resources"."canonical_url" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "reader_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"resource_id" uuid NOT NULL,
	"navigation_state" text DEFAULT 'resource' NOT NULL,
	"scroll_offset" integer,
	"page_number" integer,
	"progress" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"failure_code" text,
	"last_opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reader_session_progress_check" CHECK ("reader_sessions"."progress" BETWEEN 0 AND 100 AND ("reader_sessions"."status" <> 'completed' OR "reader_sessions"."progress" = 100)),
	CONSTRAINT "reader_session_position_check" CHECK (("reader_sessions"."scroll_offset" IS NULL OR "reader_sessions"."scroll_offset" >= 0) AND ("reader_sessions"."page_number" IS NULL OR "reader_sessions"."page_number" >= 1) AND NOT ("reader_sessions"."scroll_offset" IS NOT NULL AND "reader_sessions"."page_number" IS NOT NULL)),
	CONSTRAINT "reader_session_navigation_check" CHECK ("reader_sessions"."navigation_state" IN ('resource','history')),
	CONSTRAINT "reader_session_status_check" CHECK ("reader_sessions"."status" IN ('active','paused','completed','failed')),
	CONSTRAINT "reader_session_failure_check" CHECK (("reader_sessions"."status" = 'failed' AND "reader_sessions"."failure_code" IS NOT NULL AND "reader_sessions"."failure_code" IN ('unavailable','expired','unsupported')) OR ("reader_sessions"."status" <> 'failed' AND "reader_sessions"."failure_code" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "refresh_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"family_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"display_name" text,
	"password" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "articles" ADD CONSTRAINT "articles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "browser_sessions" ADD CONSTRAINT "browser_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reader_resources" ADD CONSTRAINT "reader_resources_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reader_sessions" ADD CONSTRAINT "reader_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reader_sessions" ADD CONSTRAINT "reader_session_owner_fk" FOREIGN KEY ("resource_id","user_id") REFERENCES "public"."reader_resources"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "articles_user_url_unique" ON "articles" USING btree ("user_id","url");--> statement-breakpoint
CREATE INDEX "articles_domain_idx" ON "articles" USING btree ("domain");--> statement-breakpoint
CREATE INDEX "articles_user_last_accessed_idx" ON "articles" USING btree ("user_id","last_accessed_at");--> statement-breakpoint
CREATE INDEX "browser_session_user_status_idx" ON "browser_sessions" USING btree ("user_id","status","last_used_at");--> statement-breakpoint
CREATE UNIQUE INDEX "reader_user_url_unique" ON "reader_resources" USING btree ("user_id","canonical_url");--> statement-breakpoint
CREATE INDEX "reader_resource_user_state_idx" ON "reader_resources" USING btree ("user_id","deleted_at","archived_at","status");--> statement-breakpoint
CREATE INDEX "reader_session_recent_idx" ON "reader_sessions" USING btree ("user_id","last_opened_at");--> statement-breakpoint
CREATE INDEX "reader_session_resource_idx" ON "reader_sessions" USING btree ("resource_id","user_id","status");--> statement-breakpoint
CREATE INDEX "reader_session_status_idx" ON "reader_sessions" USING btree ("user_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "refresh_tokens_token_hash_unique" ON "refresh_tokens" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "refresh_tokens_family_id_idx" ON "refresh_tokens" USING btree ("family_id");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_unique" ON "users" USING btree ("email");