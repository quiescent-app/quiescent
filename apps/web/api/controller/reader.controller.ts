import type { RequestHandler } from "express";

import { AppError, HttpStatus } from "../errors/appError.js";
import type { ReaderSession } from "../schema/readerSession.schema.js";
import { readerSessionService } from "../service/readerSession.service.js";
import { savedReaderService } from "../service/savedReader.service.js";
import { requireReaderBody } from "../utils/reader.utils.js";

const UUID_PATTERN = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;

function requireReaderId(id: unknown): string {
  if (typeof id !== "string" || !UUID_PATTERN.test(id)) {
    throw new AppError(HttpStatus.BAD_REQUEST, "Reader ID must be a valid UUID");
  }
  return id;
}

function readerCheckpoint(session: ReaderSession) {
  const { id, resourceId, progress, progressRevision, scrollOffset, status, endedAt } = session;
  return { id, resourceId, progress, revision: progressRevision, scrollOffset, status, endedAt };
}

const open: RequestHandler = async (req, res) => {
  const { resourceId } = requireReaderBody(req.body, ["resourceId"]);
  const { session, resource } = await savedReaderService.open(res.locals.userId, requireReaderId(resourceId));
  res.json({ ...readerCheckpoint(session), resource });
};

const get: RequestHandler = async (req, res) => {
  const { session, resource } = await savedReaderService.get(res.locals.userId, requireReaderId(req.params.id));
  res.json({ ...readerCheckpoint(session), resource });
};

const saveProgress: RequestHandler = async (req, res) => {
  const { progress, scrollOffset, revision } = requireReaderBody(req.body, ["progress", "scrollOffset", "revision"]);
  if (typeof progress !== "number" || (scrollOffset !== null && typeof scrollOffset !== "number") ||
      typeof revision !== "number" || !Number.isInteger(revision) || revision < 0 || revision > 2_147_483_647) {
    throw new AppError(HttpStatus.BAD_REQUEST, "A valid progress revision and position are required");
  }
  const session = await readerSessionService.updateProgress(res.locals.userId, requireReaderId(req.params.id),
    { progress, scrollOffset, pageNumber: null }, revision);
  res.json(readerCheckpoint(session));
};

const close: RequestHandler = async (req, res) => {
  await readerSessionService.end(res.locals.userId, requireReaderId(req.params.id));
  res.status(HttpStatus.NO_CONTENT).end();
};

export const readerController = { open, get, saveProgress, close };
