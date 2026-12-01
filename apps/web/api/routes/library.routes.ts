import { Router } from "express";

import { libraryController } from "../controller/library.controller.js";
import { requireAuth } from "../middleware/auth.middleware.js";

export const libraryRouter = Router();

libraryRouter.use(requireAuth());
libraryRouter.get("/", libraryController.listLibrary);
libraryRouter.get("/pages", libraryController.pageLibrary);
