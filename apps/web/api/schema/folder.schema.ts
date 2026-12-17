import { sql } from "drizzle-orm";
import { check, foreignKey, index, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { users } from "./user.schema.js";
import { readerResources } from "./readerResource.schema.js";

export const folderColors = ["harbor", "heather", "teal", "celadon"] as const;
export type FolderColor = typeof folderColors[number];

export const folders = pgTable("reading_folders", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  color: text("color", { enum: folderColors }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  unique("folder_owner_unique").on(t.id, t.userId),
  uniqueIndex("folder_name_unique").on(t.userId, sql`lower(${t.name})`),
  check("folder_name_check", sql`char_length(${t.name}) BETWEEN 1 AND 40 AND ${t.name} = btrim(${t.name})`),
  check("folder_color_check", sql`${t.color} IN ('harbor', 'heather', 'teal', 'celadon')`),
]);

export const folderReadings = pgTable("folder_readings", {
  folderId: uuid("folder_id").notNull(),
  resourceId: uuid("resource_id").notNull(),
  userId: uuid("user_id").notNull(),
}, (t) => [
  primaryKey({ columns: [t.folderId, t.resourceId] }),
  foreignKey({ name: "folder_reading_folder_owner_fk", columns: [t.folderId, t.userId], foreignColumns: [folders.id, folders.userId] }).onDelete("cascade"),
  foreignKey({ name: "folder_reading_resource_owner_fk", columns: [t.resourceId, t.userId], foreignColumns: [readerResources.id, readerResources.userId] }).onDelete("cascade"),
  index("folder_reading_user_resource_idx").on(t.userId, t.resourceId),
]);

export type ReadingFolder = typeof folders.$inferSelect;
export type FolderReading = typeof folderReadings.$inferSelect;
