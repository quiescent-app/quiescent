import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";

import { getDatabaseUrl } from "./config.js";
import { refreshTokens } from "../schema/refreshTokens.schema.js";
import { users } from "../schema/user.schema.js";
import { readerResources } from "../schema/readerResource.schema.js";
import { readerSessions } from "../schema/readerSession.schema.js";
import { readerAnnotations } from "../schema/readerAnnotation.schema.js";
import { folders, folderReadings } from "../schema/folder.schema.js";
import { passwordResetLimits, passwordResetTokens } from "../schema/passwordReset.schema.js";

export function createDatabase(databaseUrl = getDatabaseUrl()) {
  const client = neon(databaseUrl);
  return drizzle({
    client,
    schema: {
      users,
      refreshTokens,
      passwordResetTokens,
      passwordResetLimits,
      readerResources,
      readerSessions,
      readerAnnotations,
      folders,
      folderReadings,
    },
  });
}

export const database = createDatabase();
