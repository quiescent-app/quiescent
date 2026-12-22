import type { RequestHandler } from "express";

import { AppError, HttpStatus } from "../errors/appError.js";
import { EXTENSION_ID_PATTERN } from "../utils/cookie.utils.js";
import { getWebOrigin } from "../utils/web-origin.js";

export function isTrustedExtension(origin: string | undefined): boolean {
  const id = process.env["CHROME_EXTENSION_ID"]?.trim();
  return !!id && EXTENSION_ID_PATTERN.test(id) && origin === `chrome-extension://${id}`;
}

const ALLOWED_METHODS = "GET,POST,PUT,PATCH,DELETE,OPTIONS";
const ALLOWED_HEADERS = "Authorization,Content-Type";

/**
 * Sets CORS headers for the configured web origin and handles preflight requests.
 *
 * @returns Middleware that allows credentialed cross-origin requests from the web origin.
 */
export function corsMiddleware(): RequestHandler {
  const webOrigin = getWebOrigin();

  return (req, res, next) => {
    const origin = req.get("origin");
    res.vary("Origin");

    const extensionRefresh = req.path === "/auth/extension-refresh" &&
      !!origin && /^chrome-extension:\/\/[a-p]{32}$/.test(origin);
    const extensionSync = req.path === "/auth/extension-sync" && isTrustedExtension(origin);
    if (origin === webOrigin || extensionRefresh || extensionSync) {
      res.setHeader("Access-Control-Allow-Origin", origin!);
      res.setHeader("Access-Control-Allow-Credentials", "true");
      res.setHeader("Access-Control-Allow-Methods", ALLOWED_METHODS);
      res.setHeader("Access-Control-Allow-Headers", ALLOWED_HEADERS);
      res.setHeader("Access-Control-Max-Age", "600");
    }

    if (req.method === "OPTIONS") {
      if (origin !== webOrigin && !extensionRefresh && !extensionSync) {
        res.status(HttpStatus.FORBIDDEN).end();
        return;
      }
      res.status(HttpStatus.NO_CONTENT).end();
      return;
    }

    next();
  };
}

export function requireWebOrigin(): RequestHandler {
  const webOrigin = getWebOrigin();

  return (req, _res, next) => {
    if (req.get("origin") !== webOrigin) {
      next(new AppError(HttpStatus.FORBIDDEN, "Request origin is not allowed"));
      return;
    }
    next();
  };
}
