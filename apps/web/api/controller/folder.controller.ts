import type { RequestHandler } from "express";
import { AppError, HttpStatus } from "../errors/appError.js";
import { folderColors, type FolderColor } from "../schema/folder.schema.js";
import { folderService } from "../service/folder.service.js";
import { isUuid } from "../utils/uuid.js";

function readBody(input: unknown, allowedFields: string[]): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).some((key) => !allowedFields.includes(key))) {
    throw new AppError(HttpStatus.BAD_REQUEST, "Request body contains invalid fields");
  }
  return input as Record<string, unknown>;
}

function readName(value: unknown) {
  if (typeof value !== "string") throw new AppError(HttpStatus.BAD_REQUEST, "Folder name must be a string");
  return value;
}

function readColor(value: unknown): FolderColor | undefined {
  if (value === undefined) return undefined;
  const color = folderColors.find((candidate) => candidate === value);
  if (!color) throw new AppError(HttpStatus.BAD_REQUEST, "Choose harbor, heather, teal, or celadon");
  return color;
}

function readIds(value: unknown): string[] {
  if (!Array.isArray(value) || !value.every(isUuid)) {
    throw new AppError(HttpStatus.BAD_REQUEST, "Select valid readings or folders");
  }
  return value.map(id => id.toLowerCase());
}

const list: RequestHandler = async (_req, res) => {
  res.json(await folderService.list(res.locals.userId));
};

const create: RequestHandler = async (req, res) => {
  const { name, color, readingIds } = readBody(req.body, ["name", "color", "readingIds"]);
  const folder = await folderService.create(res.locals.userId, readName(name), readColor(color),
    readingIds === undefined ? [] : readIds(readingIds));
  res.status(HttpStatus.CREATED).json(folder);
};

const update: RequestHandler<{ id: string }> = async (req, res) => {
  const { name, color } = readBody(req.body, ["name", "color"]);
  res.json(await folderService.update(res.locals.userId, req.params.id, {
    ...(name !== undefined && { name: readName(name) }),
    ...(color !== undefined && { color: readColor(color) }),
  }));
};

const manageReadings: RequestHandler<{ id: string }> = async (req, res) => {
  const { readingIds } = readBody(req.body, ["readingIds"]);
  res.json(await folderService.manageReadings(res.locals.userId, req.params.id, readIds(readingIds)));
};

const remove: RequestHandler<{ id: string }> = async (req, res) => {
  res.json(await folderService.delete(res.locals.userId, req.params.id));
};

const updateFolderOfResource: RequestHandler<{ id: string }> = async (req, res) => {
  const { folderIds } = readBody(req.body, ["folderIds"]);
  res.json(await folderService.updateFolderOfResource(res.locals.userId, req.params.id, readIds(folderIds)));
};

export const folderController = { list, create, update, manageReadings, remove, updateFolderOfResource };
