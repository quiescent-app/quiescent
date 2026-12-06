import type { RequestHandler } from "express";
import { AppError, HttpStatus } from "../errors/appError.js";
import { readerAnnotationService } from "../service/readerAnnotation.service.js";

const list: RequestHandler<{ id: string }> = async (req, res) => {
  res.json(await readerAnnotationService.list(res.locals.userId, req.params.id));
};

const create: RequestHandler<{ id: string }> = async (req, res) => {
  const body: unknown = req.body;
  if (typeof body !== "object" || body === null || Array.isArray(body) ||
      Object.keys(body).some((key) => !["kind", "quote", "note", "startOffset", "endOffset"].includes(key))) {
    throw new AppError(HttpStatus.BAD_REQUEST, "Request body contains invalid fields");
  }
  const { kind, quote, note, startOffset, endOffset } = body as Record<string, unknown>;
  if ((kind !== "highlight" && kind !== "note") || typeof quote !== "string" || !quote.trim() || quote.includes("\0") ||
      typeof startOffset !== "number" || !Number.isInteger(startOffset) || startOffset < 0 || startOffset > 2_147_483_647 ||
      typeof endOffset !== "number" || !Number.isInteger(endOffset) || endOffset <= startOffset ||
      endOffset > 2_147_483_647 || endOffset - startOffset !== quote.length ||
      (kind === "highlight" && note !== undefined && note !== null) ||
      (kind === "note" && (typeof note !== "string" || !note.trim() || note.includes("\0")))) {
    throw new AppError(HttpStatus.BAD_REQUEST, "A valid annotation kind, quote, and position are required");
  }
  const annotation = await readerAnnotationService.create(res.locals.userId, req.params.id, {
    resourceId: req.params.id,
    kind,
    quote,
    note: kind === "note" ? (note as string).trim() : null,
    startOffset,
    endOffset,
  });
  res.status(HttpStatus.CREATED).json(annotation);
};

const remove: RequestHandler<{ id: string; annotationId: string }> = async (req, res) => {
  await readerAnnotationService.delete(res.locals.userId, req.params.id, req.params.annotationId);
  res.status(HttpStatus.NO_CONTENT).end();
};

const updateNote: RequestHandler<{ id: string; annotationId: string }> = async (req, res) => {
  const body: unknown = req.body;
  if (typeof body !== "object" || body === null || Array.isArray(body) ||
      Object.keys(body).length !== 1 || !("note" in body) ||
      typeof body.note !== "string" || !body.note.trim() || body.note.includes("\0")) {
    throw new AppError(HttpStatus.BAD_REQUEST, "A nonempty note is required");
  }
  res.json(await readerAnnotationService.updateNote(res.locals.userId, req.params.id, req.params.annotationId, body.note.trim()));
};

export const readerAnnotationController = { list, create, remove, updateNote };
