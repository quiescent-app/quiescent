import { Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import { getDatabaseUrl } from "../db/config.js";
import { AppError, HttpStatus } from "../errors/appError.js";
import { folderModel } from "../model/folder.model.js";
import { folderColors, type FolderColor } from "../schema/folder.schema.js";

export interface FolderChanges {
  name?: string;
  color?: FolderColor;
}

type SavedFolder = {
  id: string;
  name: string;
  color: FolderColor;
  createdAt: Date;
  updatedAt: Date;
};

function normalizeAndValidateFolderName(name: string) {
  const trimmed = name.trim().normalize("NFC");
  if ([...trimmed].length < 1 || [...trimmed].length > 40 || trimmed.includes("\0")) {
    throw new AppError(HttpStatus.BAD_REQUEST, "Folder names must contain 1–40 characters");
  }
  return trimmed;
}

function deduplicateAndValidateIdCount(ids: string[]) {
  const unique = [...new Set(ids)];
  if (unique.length > 20) {
    throw new AppError(HttpStatus.CONFLICT, "The limit is 20 folders per account and 20 readings per folder");
  }
  return unique;
}

export const folderService = {
  list: folderModel.list,

  async create(userId: string, name: string, color?: FolderColor, readingIds: string[] = []) {
    const normalizedName = normalizeAndValidateFolderName(name);
    const selected = deduplicateAndValidateIdCount(readingIds);
    const assignedColor = color ?? folderColors[Math.floor(Math.random() * folderColors.length)]!;
    const pool = new Pool({ connectionString: getDatabaseUrl() });
    try {
      return await drizzle({ client: pool }).transaction(async (transaction) => {
        const owner = await transaction.execute<{ id: string }>(folderModel.lockAccount(userId));
        if (!owner.rows.length) throw new AppError(HttpStatus.NOT_FOUND, "Folder or reading not found");
        const counts = await transaction.execute<{ total: number }>(folderModel.countFolders(userId));
        if (counts.rows[0]!.total >= 20) throw new AppError(HttpStatus.CONFLICT, "You can create up to 20 folders");
        const matching = await transaction.execute<{ id: string }>(folderModel.findByName(userId, normalizedName));
        if (matching.rows.length) throw new AppError(HttpStatus.CONFLICT, "A folder with this name already exists");
        const readings = await transaction.execute<{ id: string }>(folderModel.findReadings(userId, selected));
        if (readings.rows.length !== selected.length) throw new AppError(HttpStatus.NOT_FOUND, "Folder or reading not found");

        const created = await transaction.execute<SavedFolder>(folderModel.create(userId, normalizedName, assignedColor));
        const folder = created.rows[0];
        if (!folder) throw new Error("Folder insert did not return a record");
        if (selected.length) await transaction.execute(folderModel.addMemberships(
          selected.map((resourceId) => ({ folderId: folder.id, resourceId, userId })),
        ));
        return { ...folder, readingIds: selected };
      });
    } finally {
      await pool.end();
    }
  },

  async update(userId: string, folderId: string, changes: FolderChanges) {
    const name = changes.name === undefined ? undefined : normalizeAndValidateFolderName(changes.name);
    const pool = new Pool({ connectionString: getDatabaseUrl() });
    try {
      return await drizzle({ client: pool }).transaction(async (transaction) => {
        const owner = await transaction.execute<{ id: string }>(folderModel.lockAccount(userId));
        const existing = await transaction.execute<{ id: string }>(folderModel.findById(userId, folderId));
        if (!owner.rows.length || !existing.rows.length) throw new AppError(HttpStatus.NOT_FOUND, "Folder or reading not found");
        if (name !== undefined) {
          const matching = await transaction.execute<{ id: string }>(folderModel.findByName(userId, name, folderId));
          if (matching.rows.length) throw new AppError(HttpStatus.CONFLICT, "A folder with this name already exists");
        }
        const updated = await transaction.execute<SavedFolder & { readingIds: string[] }>(folderModel.update(userId, folderId, {
          ...changes, ...(name !== undefined && { name }),
        }));
        const folder = updated.rows[0];
        if (!folder) throw new AppError(HttpStatus.NOT_FOUND, "Folder or reading not found");
        return folder;
      });
    } finally {
      await pool.end();
    }
  },

  async manageReadings(userId: string, folderId: string, readingIds: string[]) {
    const selected = deduplicateAndValidateIdCount(readingIds);
    const pool = new Pool({ connectionString: getDatabaseUrl() });
    try {
      return await drizzle({ client: pool }).transaction(async (transaction) => {
        const owner = await transaction.execute<{ id: string }>(folderModel.lockAccount(userId));
        const folder = await transaction.execute<{ id: string }>(folderModel.findById(userId, folderId));
        if (!owner.rows.length || !folder.rows.length) throw new AppError(HttpStatus.NOT_FOUND, "Folder or reading not found");
        const readings = await transaction.execute<{ id: string }>(folderModel.findReadings(userId, selected));
        if (readings.rows.length !== selected.length) throw new AppError(HttpStatus.NOT_FOUND, "Folder or reading not found");

        await transaction.execute(folderModel.removeFolderReadings(userId, folderId, selected));
        if (selected.length) await transaction.execute(folderModel.addMemberships(
          selected.map((resourceId) => ({ folderId, resourceId, userId })),
        ));
        return { id: folderId, readingIds: selected };
      });
    } finally {
      await pool.end();
    }
  },

  async delete(userId: string, folderId: string) {
    const pool = new Pool({ connectionString: getDatabaseUrl() });
    try {
      return await drizzle({ client: pool }).transaction(async (transaction) => {
        const owner = await transaction.execute<{ id: string }>(folderModel.lockAccount(userId));
        if (!owner.rows.length) throw new AppError(HttpStatus.NOT_FOUND, "Folder or reading not found");
        const deleted = await transaction.execute<{ id: string }>(folderModel.delete(userId, folderId));
        const folder = deleted.rows[0];
        if (!folder) throw new AppError(HttpStatus.NOT_FOUND, "Folder or reading not found");
        return folder;
      });
    } finally {
      await pool.end();
    }
  },

  async updateFolderOfResource(userId: string, readingId: string, folderIds: string[]) {
    const selected = deduplicateAndValidateIdCount(folderIds);
    const pool = new Pool({ connectionString: getDatabaseUrl() });
    try {
      return await drizzle({ client: pool }).transaction(async (transaction) => {
        const owner = await transaction.execute<{ id: string }>(folderModel.lockAccount(userId));
        if (!owner.rows.length) throw new AppError(HttpStatus.NOT_FOUND, "Folder or reading not found");
        const readings = await transaction.execute<{ id: string }>(folderModel.findReadings(userId, [readingId]));
        const targetFolders = await transaction.execute<{ id: string }>(folderModel.findFolders(userId, selected));
        if (!readings.rows.length || targetFolders.rows.length !== selected.length) {
          throw new AppError(HttpStatus.NOT_FOUND, "Folder or reading not found");
        }
        const counts = await transaction.execute<{ total: number }>(folderModel.countOtherReadings(userId, selected, readingId));
        if (counts.rows.some(({ total }) => total >= 20)) {
          throw new AppError(HttpStatus.CONFLICT, "Each folder can contain up to 20 readings");
        }

        await transaction.execute(folderModel.removeReadingFolders(userId, readingId, selected));
        if (selected.length) await transaction.execute(folderModel.addMemberships(
          selected.map((folderId) => ({ folderId, resourceId: readingId, userId })),
        ));
        return { resourceId: readingId, folderIds: selected };
      });
    } finally {
      await pool.end();
    }
  },
};
