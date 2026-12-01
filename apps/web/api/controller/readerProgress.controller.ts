import type { RequestHandler } from "express";

import { AppError, HttpStatus } from "../errors/appError.js";
import type { ReaderSession } from "../schema/readerSession.schema.js";
import { libraryService } from "../service/library.service.js";
import { readerSessionService } from "../service/readerSession.service.js";
import { parseLibraryPageQuery } from "../utils/libraryPagination.js";

function checkpoint(session: ReaderSession) {
  const { id, resourceId, progress, progressRevision, pageNumber, scrollOffset, status, endedAt } = session;
  return { id, resourceId, progress, revision: progressRevision, pageNumber, scrollOffset, status, endedAt };
}

const listLibrary: RequestHandler = async (_req, res) => {
  res.json(await libraryService.listItems(res.locals.userId));
};

const pageLibrary: RequestHandler = async (req, res) => {
  res.json(await libraryService.pageItems(res.locals.userId, parseLibraryPageQuery(req.query)));
};

const resume: RequestHandler<{ id: string }> = async (req, res) => {
  res.json(checkpoint(await readerSessionService.open(res.locals.userId, req.params.id, true)));
};

const saveProgress: RequestHandler<{ id: string }> = async (req, res) => {
  const body: unknown = req.body;
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new AppError(HttpStatus.BAD_REQUEST, "Request body must be a JSON object");
  }
  const { progress, scrollOffset, pageNumber, revision } = body as Record<string, unknown>;
  if (typeof progress !== "number" || (scrollOffset !== null && typeof scrollOffset !== "number") ||
    (pageNumber !== null && typeof pageNumber !== "number") || typeof revision !== "number" ||
    !Number.isInteger(revision) || revision < 0 || revision > 2_147_483_647) {
    throw new AppError(HttpStatus.BAD_REQUEST, "A valid progress revision and position are required");
  }
  const session = await readerSessionService.updateProgress(res.locals.userId, req.params.id,
    { progress, scrollOffset, pageNumber }, revision);
  res.json(checkpoint(session));
};

export const readerProgressController = { listLibrary, pageLibrary, resume, saveProgress };
