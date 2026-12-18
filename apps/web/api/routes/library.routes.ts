import { Router } from "express";

import { AppError, HttpStatus } from "../errors/appError.js";
import { isUuid } from "../utils/uuid.js";

import { libraryController } from "../controller/library.controller.js";
import { requireAuth } from "../middleware/auth.middleware.js";
import { folderController } from "../controller/folder.controller.js";

export const libraryRouter = Router();

libraryRouter.use(requireAuth());
libraryRouter.param("id", (req, _res, next, id: unknown) => {
  if (!isUuid(id)) throw new AppError(HttpStatus.BAD_REQUEST, "Invalid folder or reading ID");
  req.params.id = id.toLowerCase();
  next();
});

libraryRouter.get("/", libraryController.listLibrary);
libraryRouter.get("/folders", folderController.list);
libraryRouter.post("/folders", folderController.create);
libraryRouter.patch("/folders/:id", folderController.update);
libraryRouter.put("/folders/:id/readings", folderController.manageReadings);
libraryRouter.delete("/folders/:id", folderController.remove);
libraryRouter.put("/readings/:id/folders", folderController.updateFolderOfResource);
