ALTER TABLE "reader_resources" DROP CONSTRAINT "reader_url_required_check";--> statement-breakpoint
ALTER TABLE "reader_resources" DROP CONSTRAINT "reader_resource_source_check";--> statement-breakpoint
DROP INDEX "reader_user_url_unique";--> statement-breakpoint
CREATE UNIQUE INDEX "reader_user_url_unique" ON "reader_resources" USING btree ("user_id","canonical_url") WHERE "reader_resources"."deleted_at" IS NULL;--> statement-breakpoint
ALTER TABLE "reader_resources" ADD CONSTRAINT "reader_resource_source_check" CHECK ((
    "reader_resources"."source_type" = 'url' AND "reader_resources"."canonical_url" IS NOT NULL AND
    "reader_resources"."canonical_url" ~ '^https?://[^/@?#[:space:]]+/[^#[:space:]]*$' AND
    "reader_resources"."source_domain" IS NOT NULL AND length(trim("reader_resources"."source_domain")) > 0 AND
    "reader_resources"."pdf_object_reference" IS NULL
  ) OR (
    "reader_resources"."source_type" = 'pdf' AND "reader_resources"."canonical_url" IS NULL AND "reader_resources"."source_domain" IS NULL AND
    "reader_resources"."pdf_object_reference" IS NULL AND "reader_resources"."status" IN ('pending','failed')
  ));