import { eq, sql } from "drizzle-orm";

import { database } from "../db/client.js";
import { passwordResetTokens } from "../schema/passwordReset.schema.js";

export type PasswordResetToken = typeof passwordResetTokens.$inferSelect;

export class PasswordResetModel {
  async recordRequest(emailHash: string): Promise<boolean> {
    const result = await database.execute<{ email_hash: string }>(sql`
      INSERT INTO password_reset_limits (email_hash, requested_at)
      VALUES (${emailHash}, ARRAY[now()])
      ON CONFLICT (email_hash) DO UPDATE
      SET requested_at = array_append(
        COALESCE((
          SELECT array_agg(previous.requested_at)
          FROM unnest(password_reset_limits.requested_at) AS previous(requested_at)
          WHERE previous.requested_at > now() - interval '1 hour'
        ), ARRAY[]::timestamptz[]),
        now()
      )
      WHERE (
        SELECT count(*)
        FROM unnest(password_reset_limits.requested_at) AS recent(requested_at)
        WHERE recent.requested_at > now() - interval '1 hour'
      ) < 5
      RETURNING email_hash
    `);

    return result.rows.length > 0;
  }

  async createOrReplace(input: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<void> {
    await database
      .insert(passwordResetTokens)
      .values(input)
      .onConflictDoUpdate({
        target: passwordResetTokens.userId,
        set: {
          tokenHash: input.tokenHash,
          expiresAt: input.expiresAt,
          createdAt: new Date(),
          consumedAt: null,
        },
      });
  }

  async findByHash(tokenHash: string): Promise<PasswordResetToken | null> {
    const [token] = await database
      .select()
      .from(passwordResetTokens)
      .where(eq(passwordResetTokens.tokenHash, tokenHash))
      .limit(1);

    return token ?? null;
  }

  async deleteByHash(tokenHash: string): Promise<void> {
    await database
      .delete(passwordResetTokens)
      .where(eq(passwordResetTokens.tokenHash, tokenHash));
  }

  async consumeAndResetPassword(tokenHash: string, passwordHash: string): Promise<string | null> {
    const result = await database.execute<{ email: string }>(sql`
      WITH consumed AS (
        UPDATE password_reset_tokens
        SET consumed_at = now()
        WHERE token_hash = ${tokenHash}
          AND consumed_at IS NULL
          AND expires_at > now()
        RETURNING user_id
      ), updated_user AS (
        UPDATE users
        SET password = ${passwordHash},
            updated_at = now()
        FROM consumed
        WHERE users.id = consumed.user_id
        RETURNING users.id, users.email
      ), revoked_sessions AS (
        UPDATE refresh_tokens
        SET revoked_at = now()
        WHERE user_id IN (SELECT id FROM updated_user)
          AND revoked_at IS NULL
        RETURNING id
      )
      SELECT email FROM updated_user
    `);

    return result.rows[0]?.email ?? null;
  }
}

export const passwordResetModel = new PasswordResetModel();
