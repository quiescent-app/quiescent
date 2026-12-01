import { randomUUID } from "node:crypto";
import { Router, type RequestHandler } from "express";

import { resolveReaderResource } from "../controller/readerResource.controller.js";
import { requireAuth } from "../middleware/auth.middleware.js";

export const readerRequestLogging: RequestHandler = (req, res, next) => {
  const requestId = randomUUID();
  res.locals.readerRequestId = requestId;
  res.setHeader("X-Request-Id", requestId);
  res.setHeader("Cache-Control", "no-store");
  res.append("Access-Control-Expose-Headers", "X-Request-Id");
  const started = performance.now();
  res.once("finish", () => {
    console.info(JSON.stringify({
      event: "reader.request", requestId, method: req.method, status: res.statusCode,
      durationMs: Math.round(performance.now() - started),
    }));
  });
  next();
};

export const readerRouter = Router();
readerRouter.use(requireAuth());
readerRouter.post("/resources/resolve", resolveReaderResource);
