import { sql } from "drizzle-orm";
import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { users } from "./user.schema.js";

export const passwordResetTokens = pgTable("password_reset_tokens", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  consumedAt: timestamp("consumed_at", { withTimezone: true }),
});

export const passwordResetLimits = pgTable("password_reset_limits", {
  emailHash: text("email_hash").primaryKey(),
  requestedAt: timestamp("requested_at", { withTimezone: true }).array().notNull().default(sql`ARRAY[]::timestamptz[]`),
});
