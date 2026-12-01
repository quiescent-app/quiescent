import { Router } from "express";

import { readerProgressController } from "../controller/readerProgress.controller.js";
import { requireAuth } from "../middleware/auth.middleware.js";
import { validateReaderRouteId } from "../utils/reader.utils.js";
import { readerResourceRouter } from "./readerResource.routes.js";

export const readerRouter = Router();

readerRouter.use(["/resources", "/sessions"], (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
readerRouter.use(requireAuth());
readerRouter.param("id", validateReaderRouteId);

readerRouter.get("/library", readerProgressController.listLibrary);
readerRouter.get("/library/pages", readerProgressController.pageLibrary);
readerRouter.use("/resources", readerResourceRouter);
readerRouter.patch("/sessions/:id/progress", readerProgressController.saveProgress);
