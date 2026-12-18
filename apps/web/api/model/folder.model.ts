import { and, asc, eq, inArray, ne, notInArray, sql } from "drizzle-orm";
import { database } from "../db/client.js";
import { folders, folderReadings, type FolderColor } from "../schema/folder.schema.js";
import { readerResources } from "../schema/readerResource.schema.js";
import { users } from "../schema/user.schema.js";

type NewFolderReading = typeof folderReadings.$inferInsert;

// Raw transaction.execute results use the SQL column aliases.
const folderFields = {
  id: folders.id,
  name: folders.name,
  color: folders.color,
  createdAt: sql<Date>`${folders.createdAt}`.as("createdAt"),
  updatedAt: sql<Date>`${folders.updatedAt}`.as("updatedAt"),
};

export const folderModel = {
  list(userId: string) {
    return database.select({
      ...folderFields,
      readingIds: sql<string[]>`coalesce(json_agg(${folderReadings.resourceId}) filter (where ${folderReadings.resourceId} is not null), '[]'::json)`,
    }).from(folders).leftJoin(folderReadings, and(
      eq(folderReadings.folderId, folders.id), eq(folderReadings.userId, folders.userId),
    )).where(eq(folders.userId, userId)).groupBy(folders.id).orderBy(asc(folders.createdAt), asc(folders.id));
  },

  lockAccount(userId: string) {
    return database.select({ id: users.id }).from(users)
      .where(eq(users.id, userId)).for("update");
  },

  findById(userId: string, folderId: string) {
    return database.select({ id: folders.id }).from(folders)
      .where(and(eq(folders.userId, userId), eq(folders.id, folderId))).limit(1);
  },

  findByName(userId: string, name: string, exceptId?: string) {
    return database.select({ id: folders.id }).from(folders).where(and(
      eq(folders.userId, userId), sql`lower(${folders.name}) = lower(${name})`,
      exceptId === undefined ? undefined : ne(folders.id, exceptId),
    )).limit(1);
  },

  countFolders(userId: string) {
    return database.select({ total: sql<number>`count(*)::int`.as("total") }).from(folders).where(eq(folders.userId, userId));
  },

  findReadings(userId: string, readingIds: string[]) {
    return database.select({ id: readerResources.id }).from(readerResources)
      .where(and(eq(readerResources.userId, userId), inArray(readerResources.id, readingIds)))
      .for("key share");
  },

  findFolders(userId: string, folderIds: string[]) {
    return database.select({ id: folders.id }).from(folders)
      .where(and(eq(folders.userId, userId), inArray(folders.id, folderIds)));
  },

  countOtherReadings(userId: string, folderIds: string[], readingId: string) {
    return database.select({ total: sql<number>`count(*)::int`.as("total") }).from(folderReadings)
      .where(and(eq(folderReadings.userId, userId), inArray(folderReadings.folderId, folderIds), ne(folderReadings.resourceId, readingId)))
      .groupBy(folderReadings.folderId);
  },

  create(userId: string, name: string, color: FolderColor) {
    return database.insert(folders).values({ userId, name, color }).returning(folderFields);
  },

  update(userId: string, folderId: string, changes: { name?: string; color?: FolderColor }) {
    return database.update(folders).set({ ...changes, updatedAt: sql`clock_timestamp()` })
      .where(and(eq(folders.userId, userId), eq(folders.id, folderId))).returning({
        ...folderFields,
        readingIds: sql<string[]>`(select coalesce(json_agg(resource_id), '[]'::json)
          from ${folderReadings} where folder_id = ${folderId})`.as("readingIds"),
      });
  },

  delete(userId: string, folderId: string) {
    return database.delete(folders)
      .where(and(eq(folders.userId, userId), eq(folders.id, folderId))).returning({ id: folders.id });
  },

  // Manage readings keeps the selected resources in this folder.
  removeFolderReadings(userId: string, folderId: string, keepReadingIds: string[]) {
    return database.delete(folderReadings).where(and(
      eq(folderReadings.userId, userId),
      eq(folderReadings.folderId, folderId),
      keepReadingIds.length ? notInArray(folderReadings.resourceId, keepReadingIds) : undefined,
    ));
  },

  // Move to folder keeps the selected folders for this reading.
  removeReadingFolders(userId: string, resourceId: string, keepFolderIds: string[]) {
    return database.delete(folderReadings).where(and(
      eq(folderReadings.userId, userId),
      eq(folderReadings.resourceId, resourceId),
      keepFolderIds.length ? notInArray(folderReadings.folderId, keepFolderIds) : undefined,
    ));
  },

  addMemberships(memberships: NewFolderReading[]) {
    return database.insert(folderReadings).values(memberships)
      .onConflictDoNothing({ target: [folderReadings.folderId, folderReadings.resourceId] });
  },
};
