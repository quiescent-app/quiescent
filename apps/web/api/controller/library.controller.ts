import type { RequestHandler } from "express";

import { libraryService } from "../service/library.service.js";
import { parseLibraryFilters } from "../utils/libraryFilters.js";

const listLibrary: RequestHandler = async (req, res) => {
  res.json(await libraryService.listItems(res.locals.userId, parseLibraryFilters(req.query)));
};

export const libraryController = { listLibrary };
