import { Router } from "express";

import { requireAuth } from "../middleware/auth.middleware.js";
import { readerResourceRouter } from "./readerResource.routes.js";
import { readerSessionRouter } from "./readerSession.routes.js";

export const readerRouter = Router();

readerRouter.use(["/resources", "/sessions"], (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
readerRouter.use(requireAuth());

readerRouter.use("/resources", readerResourceRouter);
readerRouter.use("/sessions", readerSessionRouter);
