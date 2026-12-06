import { Router } from "express";

import { readerProgressController } from "../controller/readerProgress.controller.js";
import { readerResourceController } from "../controller/readerResource.controller.js";
import { readerAnnotationController } from "../controller/readerAnnotation.controller.js";
import { AppError, HttpStatus } from "../errors/appError.js";
import { requireAuth } from "../middleware/auth.middleware.js";

const UUID_PATTERN = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;

export const readerRouter = Router();

readerRouter.use(["/resources", "/sessions"], (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
readerRouter.use(requireAuth());
readerRouter.param("id", (_req, _res, next, id: unknown) => {
  if (typeof id !== "string" || !UUID_PATTERN.test(id)) {
    throw new AppError(HttpStatus.BAD_REQUEST, "Reader ID must be a valid UUID");
  }
  next();
});
readerRouter.param("annotationId", (_req, _res, next, id: unknown) => {
  if (typeof id !== "string" || !UUID_PATTERN.test(id)) {
    throw new AppError(HttpStatus.BAD_REQUEST, "Reader annotation ID must be a valid UUID");
  }
  next();
});

readerRouter.post("/resources", readerResourceController.save);
readerRouter.get("/resources/by-url", readerResourceController.getByUrl);
readerRouter.get("/resources/:id", readerResourceController.get);
readerRouter.patch("/resources/:id/status", readerResourceController.updateStatus);
readerRouter.delete("/resources/:id", readerResourceController.remove);
readerRouter.post("/resources/:id/resume", readerProgressController.resume);
readerRouter.get("/resources/:id/annotations", readerAnnotationController.list);
readerRouter.post("/resources/:id/annotations", readerAnnotationController.create);
readerRouter.patch("/resources/:id/annotations/:annotationId", readerAnnotationController.updateNote);
readerRouter.delete("/resources/:id/annotations/:annotationId", readerAnnotationController.remove);

readerRouter.patch("/sessions/:id/progress", readerProgressController.saveProgress);
readerRouter.post("/sessions/:id/end", readerProgressController.end);
