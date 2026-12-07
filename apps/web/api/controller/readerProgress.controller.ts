import type { RequestHandler } from "express";

import { AppError, HttpStatus } from "../errors/appError.js";
import { readerSessionService } from "../service/readerSession.service.js";

const resume: RequestHandler<{ id: string }> = async (req, res) => {
  res.json(await readerSessionService.open(res.locals.userId, req.params.id));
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

const end: RequestHandler<{ id: string }> = async (req, res) => {
  res.json(await readerSessionService.end(res.locals.userId, req.params.id));
};

export const readerProgressController = { resume, saveProgress, end };
