import type { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { folderModel } from "../../model/folder.model.js";
import { folders, folderReadings } from "../../schema/folder.schema.js";
import { readerResources } from "../../schema/readerResource.schema.js";
import { users } from "../../schema/user.schema.js";
import { createTestDatabase } from "../database/database.js";

const state = vi.hoisted(() => ({ current: undefined as Record<PropertyKey, unknown> | undefined }));
vi.mock("../../db/client.js", () => ({ database: new Proxy({}, {
  get(_target, property) {
    if (!state.current) throw new Error("Test database has not been initialized");
    const value = Reflect.get(state.current, property, state.current);
    return typeof value === "function" ? value.bind(state.current) : value;
  },
}) }));

describe("folderModel", () => {
  let client: PGlite;
  let db: Awaited<ReturnType<typeof createTestDatabase>>["database"];
  let owner: string;
  let other: string;
  let readingIds: string[];

  async function createFolder(name = "Research", userId = owner) {
    const [folder] = await folderModel.create(userId, name, "harbor");
    return folder!.id;
  }

  beforeEach(async () => {
    ({ client, database: db } = await createTestDatabase());
    state.current = db as unknown as Record<PropertyKey, unknown>;
    const accounts = await db.insert(users).values(["one", "two"].map((name) => ({ email: `${name}@example.com`, password: "hash" }))).returning();
    owner = accounts[0]!.id;
    other = accounts[1]!.id;
    const readings = await db.insert(readerResources).values([0, 1].map((index) => ({ userId: owner, title: `Reading ${index}`, sourceType: "pdf" as const }))).returning();
    readingIds = readings.map(({ id }) => id);
  });

  afterEach(async () => {
    if (client) await client.close();
    state.current = undefined;
  });

  it("should create a folder with database-generated identity and timestamps", async () => {
    const id = await createFolder();
    const [folder] = await db.select().from(folders);
    expect(folder).toMatchObject({ id, userId: owner, name: "Research", color: "harbor" });
    expect(id).toMatch(/^[0-9a-f-]{36}$/i);
    expect(folder!.createdAt).toBeInstanceOf(Date);
    expect(folder!.updatedAt).toBeInstanceOf(Date);
  });

  it("should find only the owner's folders by ID and case-insensitive name", async () => {
    const id = await createFolder("Cafe");
    const accented = await createFolder("Café");
    await createFolder("Cafe", other);
    expect(await folderModel.findById(owner, id)).toEqual([{ id }]);
    expect(await folderModel.findById(other, id)).toEqual([]);
    expect(await folderModel.findById(owner, crypto.randomUUID())).toEqual([]);
    expect(await folderModel.findByName(owner, "cAFE")).toEqual([{ id }]);
    expect(await folderModel.findByName(owner, "CAFÉ")).toEqual([{ id: accented }]);
    expect(await folderModel.findByName(owner, "Cafe", id)).toEqual([]);
    expect(await folderModel.findByName(owner, "Missing")).toEqual([]);
  });

  it("should list folders in creation order with their memberships and empty arrays", async () => {
    const newer = await createFolder("Newer");
    const older = await createFolder("Older");
    await createFolder("Private", other);
    await db.update(folders).set({ createdAt: new Date("2026-01-01") }).where(eq(folders.id, older));
    await db.update(folders).set({ createdAt: new Date("2026-02-01") }).where(eq(folders.id, newer));
    await folderModel.addMemberships(readingIds.map((resourceId) => ({ folderId: older, resourceId, userId: owner })));
    const listed = await folderModel.list(owner);
    expect(listed.map(({ id }) => id)).toEqual([older, newer]);
    expect(listed[0]!.readingIds.toSorted()).toEqual(readingIds.toSorted());
    expect(listed[1]!.readingIds).toEqual([]);
    expect(await folderModel.list(crypto.randomUUID())).toEqual([]);
  });

  it("should return owned folders and readings for checks, including empty selections", async () => {
    const id = await createFolder();
    const foreign = await createFolder("Other", other);
    const [foreignReading] = await db.insert(readerResources).values({ userId: other, title: "Private", sourceType: "pdf" }).returning();
    expect(await folderModel.lockAccount(owner)).toEqual([{ id: owner }]);
    expect(await folderModel.lockAccount(crypto.randomUUID())).toEqual([]);
    expect(await folderModel.findFolders(owner, [id, foreign])).toEqual([{ id }]);
    expect(await folderModel.findReadings(owner, [readingIds[0]!, foreignReading!.id])).toEqual([{ id: readingIds[0] }]);
    expect(await folderModel.findFolders(owner, [])).toEqual([]);
    expect(await folderModel.findReadings(owner, [])).toEqual([]);
  });

  it("should count only owned folders and exclude the current reading from capacity checks", async () => {
    const id = await createFolder();
    const foreign = await createFolder("Other", other);
    await folderModel.addMemberships(readingIds.map((resourceId) => ({ folderId: id, resourceId, userId: owner })));
    expect(await folderModel.countFolders(owner)).toEqual([{ total: 1 }]);
    expect(await folderModel.countOtherReadings(owner, [id, foreign], readingIds[0]!)).toEqual([{ total: 1 }]);
    expect(await folderModel.countOtherReadings(other, [id], readingIds[0]!)).toEqual([]);
    expect(await folderModel.countOtherReadings(owner, [], readingIds[0]!)).toEqual([]);
  });

  it("should update folder metadata without changing its creation time or another owner's data", async () => {
    const id = await createFolder();
    const [before] = await db.select().from(folders);
    expect(await folderModel.update(owner, id, { name: "Work", color: "teal" })).toMatchObject([{ id, readingIds: [] }]);
    const [updated] = await db.select().from(folders);
    expect(updated).toMatchObject({ name: "Work", color: "teal", createdAt: before!.createdAt });
    expect(updated!.updatedAt.getTime()).toBeGreaterThanOrEqual(before!.updatedAt.getTime());
    expect(await folderModel.update(other, id, { name: "Stolen" })).toEqual([]);
    expect(await folderModel.update(owner, crypto.randomUUID(), { color: "celadon" })).toEqual([]);
  });

  it("should remove memberships by folder or reading without deleting the readings", async () => {
    const first = await createFolder("First");
    const second = await createFolder("Second");
    await folderModel.addMemberships([
      { folderId: first, resourceId: readingIds[0]!, userId: owner },
      { folderId: second, resourceId: readingIds[0]!, userId: owner },
      { folderId: second, resourceId: readingIds[1]!, userId: owner },
    ]);
    await folderModel.removeFolderReadings(other, first, []);
    expect(await db.select().from(folderReadings)).toHaveLength(3);
    await folderModel.removeFolderReadings(owner, first, []);
    await folderModel.removeReadingFolders(owner, readingIds[0]!, []);
    expect(await db.select().from(folderReadings)).toEqual([{ folderId: second, resourceId: readingIds[1], userId: owner }]);
    expect(await db.select().from(readerResources)).toHaveLength(2);
  });

  it("should delete only owned folders and cascade their memberships", async () => {
    const id = await createFolder();
    await folderModel.addMemberships([{ folderId: id, resourceId: readingIds[0]!, userId: owner }]);
    expect(await folderModel.delete(other, id)).toEqual([]);
    expect(await folderModel.delete(owner, id)).toEqual([{ id }]);
    expect(await folderModel.delete(owner, id)).toEqual([]);
    expect(await db.select().from(folderReadings)).toEqual([]);
    expect(await db.select().from(readerResources)).toHaveLength(2);
  });

  it("should enforce name, color, and per-account uniqueness constraints in the database", async () => {
    const id = await createFolder("Cafe");
    await createFolder("Café");
    await createFolder("Cafe", other);
    await expect(createFolder("cAFE")).rejects.toMatchObject({ cause: { code: "23505" } });
    for (const name of ["", " ", " Research ", "x".repeat(41)]) {
      await expect(client.query("UPDATE reading_folders SET name=$1 WHERE id=$2", [name, id])).rejects.toMatchObject({ code: "23514" });
    }
    await expect(client.query("UPDATE reading_folders SET color=$1 WHERE id=$2", ["invalid", id])).rejects.toMatchObject({ code: "23514" });
  });

  it("should enforce membership uniqueness and both composite ownership foreign keys", async () => {
    const id = await createFolder();
    const foreign = await createFolder("Other", other);
    const [foreignReading] = await db.insert(readerResources).values({ userId: other, title: "Private", sourceType: "pdf" }).returning();
    const membership = { folderId: id, resourceId: readingIds[0]!, userId: owner };
    await folderModel.addMemberships([membership]);
    await folderModel.addMemberships([membership]);
    expect(await db.select().from(folderReadings)).toHaveLength(1);
    await expect(db.insert(folderReadings).values(membership)).rejects.toMatchObject({ cause: { code: "23505" } });
    await expect(folderModel.addMemberships([{ ...membership, folderId: foreign }])).rejects.toMatchObject({ cause: { code: "23503" } });
    await expect(folderModel.addMemberships([{ ...membership, resourceId: foreignReading!.id }])).rejects.toMatchObject({ cause: { code: "23503" } });
  });

  it("should cascade memberships when a reading or account is deleted", async () => {
    const id = await createFolder();
    await folderModel.addMemberships(readingIds.map((resourceId) => ({ folderId: id, resourceId, userId: owner })));
    await db.delete(readerResources).where(eq(readerResources.id, readingIds[0]!));
    expect(await db.select().from(folderReadings)).toHaveLength(1);
    await db.delete(users).where(eq(users.id, owner));
    expect(await db.select().from(folders)).toEqual([]);
    expect(await db.select().from(folderReadings)).toEqual([]);
  });
});
