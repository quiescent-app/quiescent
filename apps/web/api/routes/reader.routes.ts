import { Router } from "express";

import { libraryController } from "../controller/library.controller.js";
import { requireAuth } from "../middleware/auth.middleware.js";
import { readerResourceRouter } from "./readerResource.routes.js";
import { readerSessionRouter } from "./readerSession.routes.js";

export const readerRouter = Router();

readerRouter.use(["/resources", "/sessions"], (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
readerRouter.use(requireAuth());

readerRouter.get("/library", libraryController.listLibrary);
readerRouter.get("/library/pages", libraryController.pageLibrary);
readerRouter.use("/resources", readerResourceRouter);
readerRouter.use("/sessions", readerSessionRouter);
