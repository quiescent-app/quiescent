import type { RequestHandler } from "express";

import { libraryService } from "../service/library.service.js";
import { parseLibraryPageQuery } from "../utils/libraryPagination.js";

const listLibrary: RequestHandler = async (_req, res) => {
  res.json(await libraryService.listItems(res.locals.userId));
};

const pageLibrary: RequestHandler = async (req, res) => {
  res.json(await libraryService.pageItems(res.locals.userId, parseLibraryPageQuery(req.query)));
};

export const libraryController = { listLibrary, pageLibrary };
