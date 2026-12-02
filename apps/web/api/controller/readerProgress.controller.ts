import type { RequestHandler } from "express";

import { AppError, HttpStatus } from "../errors/appError.js";
import { OpenReaderSessionError, readerSessionService } from "../service/readerSession.service.js";

const UUID_PATTERN = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;

const resume: RequestHandler<{ id: string }> = async (req, res) => {
  const body: unknown = req.body;
  let replaceSessionId: string | undefined;
  if (body !== undefined) {
    if (typeof body !== "object" || body === null || Array.isArray(body) ||
        Object.keys(body).some((key) => key !== "replaceSessionId")) {
      throw new AppError(HttpStatus.BAD_REQUEST, "Request body contains invalid fields");
    }
    if ("replaceSessionId" in body) {
      if (typeof body.replaceSessionId !== "string" || !UUID_PATTERN.test(body.replaceSessionId)) {
        throw new AppError(HttpStatus.BAD_REQUEST, "The session to replace must be a valid UUID");
      }
      replaceSessionId = body.replaceSessionId;
    }
  }

  try {
    res.json(await readerSessionService.open(res.locals.userId, req.params.id, replaceSessionId));
  } catch (error) {
    if (!(error instanceof OpenReaderSessionError)) throw error;
    res.status(error.statusCode).json({ error: { message: error.message, openSessionId: error.openSessionId } });
  }
};

const saveProgress: RequestHandler<{ id: string }> = async (req, res) => {
  const body: unknown = req.body;
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new AppError(HttpStatus.BAD_REQUEST, "Request body must be a JSON object");
  }
  const { progress, scrollOffset, pageNumber, revision, end = false } = body as Record<string, unknown>;
  if (typeof progress !== "number" || (scrollOffset !== null && typeof scrollOffset !== "number") ||
    (pageNumber !== null && typeof pageNumber !== "number") || typeof revision !== "number" ||
    !Number.isInteger(revision) || revision < 0 || revision > 2_147_483_647) {
    throw new AppError(HttpStatus.BAD_REQUEST, "A valid progress revision and position are required");
  }
  if (typeof end !== "boolean") {
    throw new AppError(HttpStatus.BAD_REQUEST, "The end flag must be a boolean");
  }
  res.json(await readerSessionService.updateProgress(res.locals.userId, req.params.id,
    { progress, scrollOffset, pageNumber }, revision, end));
};

export const readerProgressController = { resume, saveProgress };
