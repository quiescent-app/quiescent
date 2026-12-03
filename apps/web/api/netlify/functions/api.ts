import type { IncomingMessage } from "node:http";
import serverless from "serverless-http";
import { createApp } from "../../app.js";

export const handler = serverless(createApp(), {
  basePath: "/.netlify/functions/api",
  request(req: IncomingMessage) {
    // Rewrites can preserve the public path instead of the function URL.
    req.url = req.url?.replace(/^\/api(?=\/|\?|$)/, "") || "/";
  },
});
