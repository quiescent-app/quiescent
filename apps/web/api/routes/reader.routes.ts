import { Router } from "express";

import { readerProgressController } from "../controller/readerProgress.controller.js";
import { readerResourceController } from "../controller/readerResource.controller.js";
import { AppError, HttpStatus } from "../errors/appError.js";
import { requireAuth } from "../middleware/auth.middleware.js";

export const readerRouter = Router();

readerRouter.use(["/resources", "/sessions"], (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
readerRouter.use(requireAuth());
readerRouter.param("id", (_req, _res, next, id: string) => {
  if (!/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(id)) {
    return next(new AppError(HttpStatus.BAD_REQUEST, "Reader ID must be a valid UUID"));
  }
  next();
});

readerRouter.get("/library", readerProgressController.listLibrary);
readerRouter.get("/library/pages", readerProgressController.pageLibrary);
readerRouter.post("/resources", readerResourceController.save);
readerRouter.get("/resources/by-url", readerResourceController.getByUrl);
readerRouter.get("/resources/:id", readerResourceController.get);
readerRouter.delete("/resources/:id", readerResourceController.remove);
readerRouter.post("/resources/:id/resume", readerProgressController.resume);
readerRouter.patch("/sessions/:id/progress", readerProgressController.saveProgress);
