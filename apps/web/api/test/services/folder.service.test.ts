import { beforeEach, describe, expect, it, vi } from "vitest";

import { AppError, HttpStatus } from "../../errors/appError.js";
import { folderColors } from "../../schema/folder.schema.js";
import { folderService } from "../../service/folder.service.js";

const mocks = vi.hoisted(() => {
  const queries = {
    list: Symbol("list"), lockAccount: Symbol("lockAccount"), countFolders: Symbol("countFolders"),
    findByName: Symbol("findByName"), findById: Symbol("findById"), findReadings: Symbol("findReadings"),
    findFolders: Symbol("findFolders"), countOtherReadings: Symbol("countOtherReadings"), create: Symbol("create"),
    update: Symbol("update"), delete: Symbol("delete"), removeFolderReadings: Symbol("removeFolderReadings"),
    removeReadingFolders: Symbol("removeReadingFolders"), addMemberships: Symbol("addMemberships"),
  };
  const model = {
    list: vi.fn(), lockAccount: vi.fn(() => queries.lockAccount), countFolders: vi.fn(() => queries.countFolders),
    findByName: vi.fn(() => queries.findByName), findById: vi.fn(() => queries.findById),
    findReadings: vi.fn(() => queries.findReadings), findFolders: vi.fn(() => queries.findFolders),
    countOtherReadings: vi.fn(() => queries.countOtherReadings), create: vi.fn<(userId: string, name: string, color: string) => symbol>(() => queries.create),
    update: vi.fn(() => queries.update), delete: vi.fn(() => queries.delete),
    removeFolderReadings: vi.fn(() => queries.removeFolderReadings), removeReadingFolders: vi.fn(() => queries.removeReadingFolders),
    addMemberships: vi.fn(() => queries.addMemberships),
  };
  const execute = vi.fn<(query: symbol) => Promise<{ rows: Record<string, unknown>[] }>>();
  const transaction = vi.fn(async (work: (connection: { execute: typeof execute }) => Promise<unknown>) => work({ execute }));
  const end = vi.fn(async () => {});
  const pool = { end };
  const Pool = vi.fn(function () { return pool; });
  return { model, queries, execute, transaction, end, Pool };
});
vi.mock("../../model/folder.model.js", () => ({ folderModel: mocks.model }));
vi.mock("@neondatabase/serverless", () => ({ Pool: mocks.Pool }));
vi.mock("drizzle-orm/neon-serverless", () => ({ drizzle: () => ({ transaction: mocks.transaction }) }));
vi.mock("../../db/config.js", () => ({ getDatabaseUrl: () => "postgresql://test:test@localhost/test" }));

const userId = "00000000-0000-4000-8000-000000000001";
const folderId = "00000000-0000-4000-8000-000000000002";
const readingId = "00000000-0000-4000-8000-000000000003";
const secondFolderId = "00000000-0000-4000-8000-000000000004";
let results: Map<symbol, { rows: Record<string, unknown>[] }>;
function result(query: keyof typeof mocks.queries, rows: Record<string, unknown>[]) {
  results.set(mocks.queries[query], { rows });
}

beforeEach(() => {
  vi.clearAllMocks();
  results = new Map(Object.values(mocks.queries).map((query) => [query, { rows: [] }]));
  result("lockAccount", [{ id: userId }]);
  result("countFolders", [{ total: 0 }]);
  result("findById", [{ id: folderId }]);
  result("findReadings", [{ id: readingId }]);
  result("findFolders", [{ id: folderId }]);
  for (const operation of ["create", "update", "delete"] as const) result(operation, [{ id: folderId }]);
  mocks.execute.mockImplementation(async (query) => {
    const value = results.get(query);
    if (!value) throw new Error("Unexpected model query");
    return value;
  });
  mocks.transaction.mockImplementation(async (work) => work({ execute: mocks.execute }));
  mocks.end.mockResolvedValue(undefined);
});

describe("folderService", () => {
  it("should list the authenticated account's folders through the model", async () => {
    mocks.model.list.mockResolvedValue([]);
    await expect(folderService.list(userId)).resolves.toEqual([]);
    expect(mocks.model.list).toHaveBeenCalledExactlyOnceWith(userId);
    expect(mocks.Pool).not.toHaveBeenCalled();
  });

  it("should trim names and deduplicate initial memberships in a service-owned transaction", async () => {
    await expect(folderService.create(userId, "  Research  ", "teal", [readingId, readingId])).resolves.toEqual({ id: folderId, readingIds: [readingId] });
    expect(mocks.model.create).toHaveBeenCalledExactlyOnceWith(userId, "Research", "teal");
    expect(mocks.model.findReadings).toHaveBeenCalledWith(userId, [readingId]);
    expect(mocks.model.addMemberships).toHaveBeenCalledExactlyOnceWith([{ folderId, resourceId: readingId, userId }]);
    expect(mocks.transaction).toHaveBeenCalledOnce();
    expect(mocks.end).toHaveBeenCalledOnce();
  });

  it("should create an empty folder with an assigned allowed color", async () => {
    result("findReadings", []);
    await folderService.create(userId, "Empty");
    expect(folderColors).toContain(mocks.model.create.mock.calls[0]![2]);
    expect(mocks.model.addMemberships).not.toHaveBeenCalled();
  });

  it("should count Unicode characters rather than UTF-16 code units", async () => {
    const name = "😀".repeat(40);
    result("findReadings", []);
    await folderService.create(userId, name, "harbor");
    expect(mocks.model.create).toHaveBeenCalledWith(userId, name, "harbor");
  });

  it.each(["", "   ", "x".repeat(41)])("should reject an invalid name before opening a connection: %s", async (name) => {
    await expect(folderService.create(userId, name)).rejects.toMatchObject({ statusCode: HttpStatus.BAD_REQUEST } satisfies Partial<AppError>);
    expect(mocks.Pool).not.toHaveBeenCalled();
    expect(mocks.model.create).not.toHaveBeenCalled();
  });

  it.each(["create", "manageReadings", "updateFolderOfResource"] as const)("should reject oversized selections before starting %s", async (operation) => {
    const ids = Array.from({ length: 21 }, (_, index) => `reading-${index}`);
    const pending = operation === "create" ? folderService.create(userId, "Name", "harbor", ids)
      : folderService[operation](userId, operation === "manageReadings" ? folderId : readingId, ids);
    await expect(pending).rejects.toMatchObject({ statusCode: HttpStatus.CONFLICT });
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("should reject creation at the account limit without writing a folder", async () => {
    result("countFolders", [{ total: 20 }]);
    await expect(folderService.create(userId, "Overflow", "teal", [readingId])).rejects.toMatchObject({ statusCode: HttpStatus.CONFLICT, message: "You can create up to 20 folders" });
    expect(mocks.model.create).not.toHaveBeenCalled();
    expect(mocks.model.addMemberships).not.toHaveBeenCalled();
    expect(mocks.end).toHaveBeenCalledOnce();
  });

  it("should reject duplicate creation names and skip insertion", async () => {
    result("findByName", [{ id: secondFolderId }]);
    await expect(folderService.create(userId, "Duplicate", "teal", [readingId])).rejects.toMatchObject({ statusCode: HttpStatus.CONFLICT });
    expect(mocks.model.create).not.toHaveBeenCalled();
  });

  it("should reject unowned initial readings before creating a folder", async () => {
    result("findReadings", []);
    await expect(folderService.create(userId, "Private", "teal", [readingId])).rejects.toMatchObject({ statusCode: HttpStatus.NOT_FOUND });
    expect(mocks.model.create).not.toHaveBeenCalled();
    expect(mocks.model.addMemberships).not.toHaveBeenCalled();
  });

  it("should report an insert that returned no folder and release the connection", async () => {
    result("create", []);
    await expect(folderService.create(userId, "Name", "teal", [readingId])).rejects.toThrow("Folder insert did not return a record");
    expect(mocks.model.addMemberships).not.toHaveBeenCalled();
    expect(mocks.end).toHaveBeenCalledOnce();
  });

  it("should normalize a rename and preserve separately supplied color changes", async () => {
    await expect(folderService.update(userId, folderId, { name: " Work ", color: "celadon" })).resolves.toEqual({ id: folderId });
    expect(mocks.model.findByName).toHaveBeenCalledWith(userId, "Work", folderId);
    expect(mocks.model.update).toHaveBeenCalledWith(userId, folderId, { name: "Work", color: "celadon" });
  });

  it("should change color without checking or replacing the name", async () => {
    await folderService.update(userId, folderId, { color: "heather" });
    expect(mocks.model.findByName).not.toHaveBeenCalled();
    expect(mocks.model.update).toHaveBeenCalledWith(userId, folderId, { color: "heather" });
  });

  it("should reject a duplicate rename without updating the folder", async () => {
    result("findByName", [{ id: secondFolderId }]);
    await expect(folderService.update(userId, folderId, { name: "Duplicate" })).rejects.toMatchObject({ statusCode: HttpStatus.CONFLICT });
    expect(mocks.model.update).not.toHaveBeenCalled();
  });

  it.each(["update", "manageReadings"] as const)("should reject a missing or unowned folder before %s writes", async (operation) => {
    result("findById", []);
    const pending = operation === "update" ? folderService.update(userId, folderId, { name: "Name" })
      : folderService.manageReadings(userId, folderId, [readingId]);
    await expect(pending).rejects.toMatchObject({ statusCode: HttpStatus.NOT_FOUND });
    expect(mocks.model.update).not.toHaveBeenCalled();
    expect(mocks.model.removeFolderReadings).not.toHaveBeenCalled();
  });

  it("should replace a folder's readings with the deduplicated selection", async () => {
    await expect(folderService.manageReadings(userId, folderId, [readingId, readingId])).resolves.toEqual({ id: folderId, readingIds: [readingId] });
    expect(mocks.model.removeFolderReadings).toHaveBeenCalledExactlyOnceWith(userId, folderId, [readingId]);
    expect(mocks.model.addMemberships).toHaveBeenCalledExactlyOnceWith([{ folderId, resourceId: readingId, userId }]);
  });

  it("should empty a folder without attempting an empty insert", async () => {
    result("findReadings", []);
    await folderService.manageReadings(userId, folderId, []);
    expect(mocks.model.removeFolderReadings).toHaveBeenCalledWith(userId, folderId, []);
    expect(mocks.model.addMemberships).not.toHaveBeenCalled();
  });

  it("should reject unowned readings before removing existing memberships", async () => {
    result("findReadings", []);
    await expect(folderService.manageReadings(userId, folderId, [readingId])).rejects.toMatchObject({ statusCode: HttpStatus.NOT_FOUND });
    expect(mocks.model.removeFolderReadings).not.toHaveBeenCalled();
  });

  it("should file a reading in multiple folders and check capacity excluding that reading", async () => {
    result("findFolders", [{ id: folderId }, { id: secondFolderId }]);
    result("countOtherReadings", [{ total: 19 }]);
    await expect(folderService.updateFolderOfResource(userId, readingId, [folderId, secondFolderId, folderId])).resolves.toEqual({ resourceId: readingId, folderIds: [folderId, secondFolderId] });
    expect(mocks.model.countOtherReadings).toHaveBeenCalledWith(userId, [folderId, secondFolderId], readingId);
    expect(mocks.model.addMemberships).toHaveBeenCalledWith([
      { folderId, resourceId: readingId, userId }, { folderId: secondFolderId, resourceId: readingId, userId },
    ]);
  });

  it("should reject a full destination before removing the current memberships", async () => {
    result("countOtherReadings", [{ total: 20 }]);
    await expect(folderService.updateFolderOfResource(userId, readingId, [folderId])).rejects.toMatchObject({ statusCode: HttpStatus.CONFLICT });
    expect(mocks.model.removeReadingFolders).not.toHaveBeenCalled();
    expect(mocks.model.addMemberships).not.toHaveBeenCalled();
  });

  it.each(["findReadings", "findFolders"] as const)("should reject an unowned selection from %s before filing", async (query) => {
    result(query, []);
    await expect(folderService.updateFolderOfResource(userId, readingId, [folderId])).rejects.toMatchObject({ statusCode: HttpStatus.NOT_FOUND });
    expect(mocks.model.removeReadingFolders).not.toHaveBeenCalled();
  });

  it("should unfile a reading without inserting memberships", async () => {
    result("findFolders", []);
    await folderService.updateFolderOfResource(userId, readingId, []);
    expect(mocks.model.removeReadingFolders).toHaveBeenCalledWith(userId, readingId, []);
    expect(mocks.model.addMemberships).not.toHaveBeenCalled();
  });

  it("should delete an owned folder and return not found for an absent folder", async () => {
    await expect(folderService.delete(userId, folderId)).resolves.toEqual({ id: folderId });
    expect(mocks.model.delete).toHaveBeenCalledWith(userId, folderId);
    result("delete", []);
    await expect(folderService.delete(userId, folderId)).rejects.toMatchObject({ statusCode: HttpStatus.NOT_FOUND });
  });

  it("should reject an authenticated account that no longer exists", async () => {
    result("lockAccount", []);
    await expect(folderService.delete(userId, folderId)).rejects.toMatchObject({ statusCode: HttpStatus.NOT_FOUND });
    expect(mocks.model.delete).not.toHaveBeenCalled();
  });

  it.each(["create", "update", "manageReadings", "delete", "updateFolderOfResource"] as const)("should propagate transaction errors and close the connection for %s", async (operation) => {
    const error = new Error("Database unavailable");
    mocks.execute.mockRejectedValueOnce(error);
    const pending = operation === "create" ? folderService.create(userId, "Name", "teal", [readingId])
      : operation === "update" ? folderService.update(userId, folderId, { name: "Name" })
      : operation === "delete" ? folderService.delete(userId, folderId)
      : folderService[operation](userId, operation === "manageReadings" ? folderId : readingId, [operation === "manageReadings" ? readingId : folderId]);
    await expect(pending).rejects.toBe(error);
    expect(mocks.end).toHaveBeenCalledOnce();
  });
});
