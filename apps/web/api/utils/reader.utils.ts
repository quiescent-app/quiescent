import type { RequestParamHandler } from "express";

import { AppError, HttpStatus } from "../errors/appError.js";

const UUID_PATTERN = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;

export function requireReaderId(id: unknown): string {
  if (typeof id !== "string" || !UUID_PATTERN.test(id)) {
    throw new AppError(HttpStatus.BAD_REQUEST, "Reader ID must be a valid UUID");
  }
  return id;
}

export const validateReaderRouteId: RequestParamHandler = (_req, _res, next, id: unknown) => {
  requireReaderId(id);
  next();
};

export function requireReaderBody(body: unknown, fields: string[]): Record<string, unknown> {
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      Object.keys(body).some((key) => !fields.includes(key))) {
    throw new AppError(HttpStatus.BAD_REQUEST, "Request body contains invalid fields");
  }
  return body as Record<string, unknown>;
}
