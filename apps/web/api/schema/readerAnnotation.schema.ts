import { sql } from "drizzle-orm";
import { check, foreignKey, index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { readerResources } from "./readerResource.schema.js";
import { users } from "./user.schema.js";

const date = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export const readerAnnotations = pgTable("reader_annotations", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  resourceId: uuid("resource_id").notNull(),
  kind: text("kind", { enum: ["highlight", "note"] }).notNull(),
  quote: text("quote").notNull(),
  note: text("note"),
  startOffset: integer("start_offset").notNull(),
  endOffset: integer("end_offset").notNull(),
  createdAt: date("created_at").defaultNow().notNull(),
}, (t) => [
  foreignKey({
    name: "reader_annotation_owner_fk",
    columns: [t.resourceId, t.userId],
    foreignColumns: [readerResources.id, readerResources.userId],
  }).onDelete("cascade"),
  index("reader_annotation_resource_idx").on(t.resourceId, t.userId, t.startOffset),
  check("reader_annotation_kind_check", sql`${t.kind} IN ('highlight','note')`),
  check("reader_annotation_quote_check", sql`length(trim(${t.quote})) > 0`),
  check("reader_annotation_note_check", sql`(
    (${t.kind} = 'highlight' AND (${t.note} IS NULL OR length(trim(${t.note})) > 0))
    OR (${t.kind} = 'note' AND ${t.note} IS NOT NULL AND length(trim(${t.note})) > 0)
  )`),
  check("reader_annotation_position_check", sql`${t.startOffset} >= 0 AND ${t.endOffset} > ${t.startOffset}`),
]);

export type ReaderAnnotation = typeof readerAnnotations.$inferSelect;
