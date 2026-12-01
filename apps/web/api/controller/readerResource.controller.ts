import type { RequestHandler } from "express";

import { AppError, HttpStatus } from "../errors/appError.js";
import { readerResourceService } from "../service/readerResource.service.js";
import { requireReaderBody } from "../utils/reader.utils.js";

export const resolveReaderResource: RequestHandler = async (req, res) => {
  const { url, title, content } = requireReaderBody(req.body, ["url", "title", "content"]);
  if (typeof url !== "string") throw new AppError(HttpStatus.BAD_REQUEST, "Article URL is required");
  let snapshot: { title: string; content: string } | undefined;
  if (title !== undefined || content !== undefined) {
    if (typeof title !== "string" || !title.trim() || title.includes("\0") ||
        typeof content !== "string" || !content.trim() || content.includes("\0")) {
      throw new AppError(HttpStatus.BAD_REQUEST, "Article title and text are required together");
    }
    snapshot = { title, content };
  }
  const { resource, created } = await readerResourceService.resolveSavedResource(res.locals.userId, url, snapshot);
  res.set("Cache-Control", "no-store").status(created ? HttpStatus.CREATED : HttpStatus.OK).json({
    id: resource.id, title: resource.title, sourceDomain: resource.sourceDomain, status: resource.status,
  });
};
