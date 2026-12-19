-- Some environments already have both tables from an earlier recovery flow.
-- Keep their request history and consumed tokens intact.
CREATE TABLE IF NOT EXISTS "password_reset_limits" (
  "email_hash" text PRIMARY KEY NOT NULL,
  "requested_at" timestamptz[] DEFAULT ARRAY[]::timestamptz[] NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "password_reset_tokens" (
  "user_id" uuid PRIMARY KEY NOT NULL,
  "token_hash" text NOT NULL,
  "expires_at" timestamptz NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "consumed_at" timestamptz,
  CONSTRAINT "password_reset_tokens_token_hash_unique" UNIQUE("token_hash"),
  CONSTRAINT "password_reset_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id")
    REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action
);
--> statement-breakpoint
-- Fail before journaling if a same-named table has incompatible columns.
SELECT email_hash, requested_at FROM password_reset_limits LIMIT 0;
--> statement-breakpoint
SELECT user_id, token_hash, expires_at, created_at, consumed_at FROM password_reset_tokens LIMIT 0;
