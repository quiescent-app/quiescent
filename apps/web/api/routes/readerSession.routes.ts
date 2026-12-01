import { Router } from "express";

import { readerSessionController } from "../controller/readerSession.controller.js";
import { validateReaderRouteId } from "../utils/reader.utils.js";

export const readerSessionRouter = Router();
readerSessionRouter.param("id", validateReaderRouteId);
readerSessionRouter.post("/", readerSessionController.open);
readerSessionRouter.get("/:id", readerSessionController.get);
readerSessionRouter.patch("/:id/progress", readerSessionController.saveProgress);
readerSessionRouter.delete("/:id", readerSessionController.close);
