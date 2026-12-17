ALTER TABLE "reader_sessions" DROP CONSTRAINT "reader_session_position_check";
--> statement-breakpoint
ALTER TABLE "reader_sessions" ADD CONSTRAINT "reader_session_position_check" CHECK (
  ("scroll_offset" IS NULL OR "scroll_offset" >= 0) AND ("page_number" IS NULL OR "page_number" >= 1)
);
--> statement-breakpoint
CREATE TABLE "folder_readings" (
	"folder_id" uuid NOT NULL,
	"resource_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	CONSTRAINT "folder_readings_folder_id_resource_id_pk" PRIMARY KEY("folder_id","resource_id")
);
--> statement-breakpoint
CREATE TABLE "reading_folders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"color" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "folder_owner_unique" UNIQUE("id","user_id"),
	CONSTRAINT "folder_name_check" CHECK (char_length("reading_folders"."name") BETWEEN 1 AND 40 AND "reading_folders"."name" = btrim("reading_folders"."name")),
	CONSTRAINT "folder_color_check" CHECK ("reading_folders"."color" IN ('harbor', 'heather', 'teal', 'celadon'))
);
--> statement-breakpoint
ALTER TABLE "folder_readings" ADD CONSTRAINT "folder_reading_folder_owner_fk" FOREIGN KEY ("folder_id","user_id") REFERENCES "public"."reading_folders"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "folder_readings" ADD CONSTRAINT "folder_reading_resource_owner_fk" FOREIGN KEY ("resource_id","user_id") REFERENCES "public"."reader_resources"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reading_folders" ADD CONSTRAINT "reading_folders_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "folder_reading_user_resource_idx" ON "folder_readings" USING btree ("user_id","resource_id");--> statement-breakpoint
CREATE UNIQUE INDEX "folder_name_unique" ON "reading_folders" USING btree ("user_id",lower("name"));
