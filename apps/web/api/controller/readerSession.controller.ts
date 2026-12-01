import type { RequestHandler } from "express";

import { AppError, HttpStatus } from "../errors/appError.js";
import type { ReaderResource } from "../schema/readerResource.schema.js";
import type { ReaderSession } from "../schema/readerSession.schema.js";
import { readerResourceService } from "../service/readerResource.service.js";
import { readerSessionService } from "../service/readerSession.service.js";

const UUID_PATTERN = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;

function readerCheckpoint(session: ReaderSession) {
  const { id, resourceId, progress, progressRevision, scrollOffset, pageNumber, status, endedAt } = session;
  return { id, resourceId, progress, revision: progressRevision, scrollOffset, pageNumber, status, endedAt };
}

function readableResource(resource: ReaderResource) {
  if (resource.sourceType === "pdf") throw new AppError(HttpStatus.CONFLICT, "PDF upload is not ready");
  const { id, title, sourceDomain, content } = resource;
  if (!content?.trim()) {
    throw new AppError(HttpStatus.CONFLICT, "This saved item doesn’t have a text copy to read here.");
  }
  return { id, title, sourceDomain, content };
}

const open: RequestHandler = async (req, res) => {
  const body: unknown = req.body;
  if (typeof body !== "object" || body === null || Array.isArray(body) ||
      Object.keys(body).some((key) => key !== "resourceId")) {
    throw new AppError(HttpStatus.BAD_REQUEST, "Request body contains invalid fields");
  }
  const { resourceId } = body as Record<string, unknown>;
  if (typeof resourceId !== "string" || !UUID_PATTERN.test(resourceId)) {
    throw new AppError(HttpStatus.BAD_REQUEST, "Reader ID must be a valid UUID");
  }
  const userId = res.locals.userId;
  const resource = readableResource(await readerResourceService.findById(userId, resourceId));
  const session = await readerSessionService.open(userId, resource.id, true);
  res.json({ ...readerCheckpoint(session), resource });
};

const get: RequestHandler<{ id: string }> = async (req, res) => {
  const userId = res.locals.userId;
  const session = await readerSessionService.findById(userId, req.params.id);
  const resource = readableResource(await readerResourceService.findById(userId, session.resourceId));
  res.json({ ...readerCheckpoint(session), resource });
};

const saveProgress: RequestHandler<{ id: string }> = async (req, res) => {
  const body: unknown = req.body;
  if (typeof body !== "object" || body === null || Array.isArray(body) ||
      Object.keys(body).some((key) => !["progress", "scrollOffset", "pageNumber", "revision"].includes(key))) {
    throw new AppError(HttpStatus.BAD_REQUEST, "Request body contains invalid fields");
  }
  const { progress, scrollOffset, pageNumber = null, revision } = body as Record<string, unknown>;
  if (typeof progress !== "number" || (scrollOffset !== null && typeof scrollOffset !== "number") ||
      (pageNumber !== null && typeof pageNumber !== "number") ||
      typeof revision !== "number" || !Number.isInteger(revision) || revision < 0 || revision > 2_147_483_647) {
    throw new AppError(HttpStatus.BAD_REQUEST, "A valid progress revision and position are required");
  }
  const session = await readerSessionService.updateProgress(res.locals.userId, req.params.id,
    { progress, scrollOffset, pageNumber }, revision);
  res.json(readerCheckpoint(session));
};

const close: RequestHandler<{ id: string }> = async (req, res) => {
  await readerSessionService.end(res.locals.userId, req.params.id);
  res.status(HttpStatus.NO_CONTENT).end();
};

export const readerSessionController = { open, get, saveProgress, close };
