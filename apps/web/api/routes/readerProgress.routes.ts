import { Router } from "express";

import { AppError, HttpStatus } from "../errors/appError.js";
import { requireAuth } from "../middleware/auth.middleware.js";
import { listLibraryItems } from "../model/library.model.js";
import type { ReaderSession } from "../schema/readerSession.schema.js";
import { readerSessionService } from "../service/readerSession.service.js";

const router = Router();
router.use(requireAuth());
router.param("id", (_req, _res, next, id: string) => {
  if (!/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(id)) {
    return next(new AppError(HttpStatus.BAD_REQUEST, "Reader ID must be a valid UUID"));
  }
  next();
});

function checkpoint(session: ReaderSession) {
  const { id, resourceId, progress, progressRevision, pageNumber, scrollOffset, status, endedAt } = session;
  return { id, resourceId, progress, revision: progressRevision, pageNumber, scrollOffset, status, endedAt };
}

router.get("/library", async (_req, res) => {
  res.json(await listLibraryItems({ userId: res.locals.userId }));
});

router.post("/resources/:id/resume", async (req, res) => {
  res.json(checkpoint(await readerSessionService.open(res.locals.userId, req.params.id, true)));
});

router.patch("/sessions/:id/progress", async (req, res) => {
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
});

export const readerProgressRouter = router;
