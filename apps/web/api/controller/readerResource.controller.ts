import type { RequestHandler } from "express";

import { AppError, HttpStatus } from "../errors/appError.js";
import type { ReaderResource } from "../schema/readerResource.schema.js";
import { readerResourceService } from "../service/readerResource.service.js";

function metadata(resource: ReaderResource) {
  const { id, url, sourceType, title, sourceDomain, status, createdAt, lastAccessedAt, updatedAt } = resource;
  return { id, url, sourceType, title, sourceDomain, status, createdAt, lastAccessedAt, updatedAt,
    hasContent: Boolean(resource.content?.trim()) };
}

const save: RequestHandler = async (req, res) => {
  const body: unknown = req.body;
  if (typeof body !== "object" || body === null || Array.isArray(body) ||
      Object.keys(body).some((key) => !["url", "title", "content"].includes(key))) {
    throw new AppError(HttpStatus.BAD_REQUEST, "Request body contains invalid fields");
  }
  const { url, title, content } = body as Record<string, unknown>;
  if (typeof url !== "string") {
    throw new AppError(HttpStatus.BAD_REQUEST, "Article URL is required");
  }
  if (typeof title !== "string" || !title.trim() || title.includes("\0") ||
      typeof content !== "string" || !content.trim() || content.includes("\0")) {
    throw new AppError(HttpStatus.BAD_REQUEST, "Article title and content are required");
  }
  const { resource, created } = await readerResourceService.resolveUrl(res.locals.userId, { url, title, content });
  res.status(created ? HttpStatus.CREATED : HttpStatus.OK).json(metadata(resource));
};

const get: RequestHandler<{ id: string }> = async (req, res) => {
  const resource = await readerResourceService.findById(res.locals.userId, req.params.id);
  const item = metadata(resource);
  res.json({ ...item, content: item.hasContent ? resource.content : null });
};

const getByUrl: RequestHandler = async (req, res) => {
  const { url } = req.query;
  if (typeof url !== "string") {
    throw new AppError(HttpStatus.BAD_REQUEST, "Article URL is required");
  }
  const resource = await readerResourceService.findByUrl(res.locals.userId, url);
  res.json(metadata(resource));
};

const remove: RequestHandler<{ id: string }> = async (req, res) => {
  await readerResourceService.delete(res.locals.userId, req.params.id);
  res.status(HttpStatus.NO_CONTENT).end();
};

const updateStatus: RequestHandler<{ id: string }> = async (req, res) => {
  const body: unknown = req.body;
  if (typeof body !== "object" || body === null || Array.isArray(body) ||
      !("status" in body) || Object.keys(body).length !== 1) {
    throw new AppError(HttpStatus.BAD_REQUEST, "A resource status is required");
  }
  res.json({ status: await readerResourceService.setLibraryStatus(res.locals.userId, req.params.id, body.status) });
};

export const readerResourceController = { save, get, getByUrl, remove, updateStatus };
