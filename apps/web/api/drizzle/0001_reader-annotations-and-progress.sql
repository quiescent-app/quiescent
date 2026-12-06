CREATE TABLE "reader_annotations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"resource_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"quote" text NOT NULL,
	"note" text,
	"start_offset" integer NOT NULL,
	"end_offset" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reader_annotation_kind_check" CHECK ("reader_annotations"."kind" IN ('highlight','note')),
	CONSTRAINT "reader_annotation_quote_check" CHECK (length(trim("reader_annotations"."quote")) > 0),
	CONSTRAINT "reader_annotation_note_check" CHECK ((
    ("reader_annotations"."kind" = 'highlight' AND ("reader_annotations"."note" IS NULL OR length(trim("reader_annotations"."note")) > 0))
    OR ("reader_annotations"."kind" = 'note' AND "reader_annotations"."note" IS NOT NULL AND length(trim("reader_annotations"."note")) > 0)
  )),
	CONSTRAINT "reader_annotation_position_check" CHECK ("reader_annotations"."start_offset" >= 0 AND "reader_annotations"."end_offset" > "reader_annotations"."start_offset")
);
--> statement-breakpoint
ALTER TABLE "reader_resources" ADD COLUMN "content" text;--> statement-breakpoint
ALTER TABLE "reader_sessions" ADD COLUMN "progress_revision" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "reader_annotations" ADD CONSTRAINT "reader_annotations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reader_annotations" ADD CONSTRAINT "reader_annotation_owner_fk" FOREIGN KEY ("resource_id","user_id") REFERENCES "public"."reader_resources"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "reader_annotation_resource_idx" ON "reader_annotations" USING btree ("resource_id","user_id","start_offset");