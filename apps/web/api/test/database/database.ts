import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";

import { refreshTokens } from "../../schema/refreshTokens.schema.js";
import { users } from "../../schema/user.schema.js";
import { readerResources } from "../../schema/readerResource.schema.js";
import { readerSessions } from "../../schema/readerSession.schema.js";
import { folders, folderReadings } from "../../schema/folder.schema.js";
import { passwordResetLimits, passwordResetTokens } from "../../schema/passwordReset.schema.js";

const schema = {
  users,
  refreshTokens,
  passwordResetTokens,
  passwordResetLimits,
  readerResources,
  readerSessions,
  folders,
  folderReadings,
};

const schemaPath = fileURLToPath(new URL("./schema.sql", import.meta.url));

export async function createTestDatabase() {
  const client = new PGlite();

  try {
    const database = drizzle(client, { schema });

    const schemaSql = readFileSync(schemaPath, "utf8");

    await client.exec(schemaSql);

    return { client, database };
  } catch (error) {
    await client.close();
    throw error;
  }
}
