import type { RequestHandler } from "express";

import { libraryService } from "../service/library.service.js";

const listLibrary: RequestHandler = async (_req, res) => {
  res.json(await libraryService.listItems(res.locals.userId));
};

export const libraryController = { listLibrary };
