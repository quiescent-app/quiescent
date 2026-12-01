import { Router } from "express";

import { readerResourceController } from "../controller/readerResource.controller.js";
import { readerSessionController } from "../controller/readerSession.controller.js";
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

readerRouter.post("/resources", readerResourceController.save);
readerRouter.get("/resources/by-url", readerResourceController.getByUrl);
readerRouter.get("/resources/:id", readerResourceController.get);
readerRouter.delete("/resources/:id", readerResourceController.remove);

readerRouter.post("/sessions", readerSessionController.open);
readerRouter.get("/sessions/:id", readerSessionController.get);
readerRouter.patch("/sessions/:id/progress", readerSessionController.saveProgress);
readerRouter.delete("/sessions/:id", readerSessionController.close);
