import { Router } from "express";

import { resolveReaderResource } from "../controller/readerResource.controller.js";
import { requireAuth } from "../middleware/auth.middleware.js";

export const readerRouter = Router();
readerRouter.use(requireAuth());
readerRouter.post("/resources/resolve", resolveReaderResource);
