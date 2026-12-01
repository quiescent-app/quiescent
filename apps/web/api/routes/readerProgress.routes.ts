import { Router } from "express";

import { readerProgressController } from "../controller/readerProgress.controller.js";
import { AppError, HttpStatus } from "../errors/appError.js";
import { requireAuth } from "../middleware/auth.middleware.js";

const router = Router();
router.use(requireAuth());
router.param("id", (_req, _res, next, id: string) => {
  if (!/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(id)) {
    return next(new AppError(HttpStatus.BAD_REQUEST, "Reader ID must be a valid UUID"));
  }
  next();
});

router.get("/library", readerProgressController.listLibrary);
router.get("/library/pages", readerProgressController.pageLibrary);
router.post("/resources/:id/resume", readerProgressController.resume);
router.patch("/sessions/:id/progress", readerProgressController.saveProgress);

export const readerProgressRouter = router;
