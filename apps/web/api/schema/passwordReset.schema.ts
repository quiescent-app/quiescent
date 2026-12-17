import { sql } from "drizzle-orm";
import { pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { users } from "./user.schema.js";

export const passwordResetTokens = pgTable(
  "password_reset_tokens",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    expiresAt: timestamp("expires_at", { mode: "date", withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true })
      .defaultNow()
      .notNull(),
    consumedAt: timestamp("consumed_at", { mode: "date", withTimezone: true }),
  },
  (table) => [uniqueIndex("password_reset_tokens_token_hash_unique").on(table.tokenHash)],
);

export const passwordResetLimits = pgTable("password_reset_limits", {
  emailHash: text("email_hash").primaryKey(),
  requestedAt: timestamp("requested_at", { mode: "date", withTimezone: true })
    .array()
    .notNull()
    .default(sql`ARRAY[]::timestamptz[]`),
});
