import { Router } from "express";

import { readerProgressController } from "../controller/readerProgress.controller.js";
import { readerResourceController } from "../controller/readerResource.controller.js";
import { validateReaderRouteId } from "../utils/reader.utils.js";

export const readerResourceRouter = Router();
readerResourceRouter.param("id", validateReaderRouteId);
readerResourceRouter.post("/", readerResourceController.save);
readerResourceRouter.get("/by-url", readerResourceController.getByUrl);
readerResourceRouter.get("/:id", readerResourceController.get);
readerResourceRouter.delete("/:id", readerResourceController.remove);
readerResourceRouter.post("/:id/resume", readerProgressController.resume);
