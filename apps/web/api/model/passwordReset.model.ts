import { sql } from "drizzle-orm";
import { database } from "../db/client.js";

export const RESET_MINUTES = 15;

// Shared across serverless instances. Conflict updates serialize concurrent requests.
export async function allowResetRequest(ipKey: string, emailKey: string) {
  const result = await database.execute(sql`
    WITH cleanup AS (
      DELETE FROM password_reset_limits
      WHERE expires_at <= now() AND key NOT IN (${ipKey}, ${emailKey})
    ), attempts AS (
      INSERT INTO password_reset_limits AS limits (key, attempts, expires_at)
      VALUES (${ipKey}, 1, now() + interval '15 minutes'),
             (${emailKey}, 1, now() + interval '15 minutes')
      ON CONFLICT (key) DO UPDATE SET
        attempts = CASE WHEN limits.expires_at <= now() THEN 1 ELSE limits.attempts + 1 END,
        expires_at = CASE WHEN limits.expires_at <= now()
          THEN excluded.expires_at ELSE limits.expires_at END
      RETURNING key, attempts
    )
    SELECT 1 FROM attempts
    WHERE attempts > CASE WHEN key = ${ipKey} THEN 20 ELSE 3 END
  `);
  return result.rows.length === 0;
}

export async function issueReset(email: string, hash: string) {
  const result = await database.execute(sql`
    INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
    SELECT id, ${hash}, now() + ${RESET_MINUTES} * interval '1 minute'
    FROM users WHERE email = ${email}
    ON CONFLICT (user_id) DO UPDATE SET
      token_hash = excluded.token_hash, expires_at = excluded.expires_at
    RETURNING user_id
  `);
  return result.rows.length > 0;
}

export async function hasActiveReset(hash: string) {
  const result = await database.execute(sql`
    SELECT 1 FROM password_reset_tokens WHERE token_hash = ${hash} AND expires_at > now()
  `);
  return result.rows.length > 0;
}

// Neon HTTP runs this as one atomic statement. Only one concurrent submission can win.
export async function consumeReset(hash: string, passwordHash: string) {
  const result = await database.execute(sql`
    WITH consumed AS (
      DELETE FROM password_reset_tokens
      WHERE token_hash = ${hash} AND expires_at > now()
      RETURNING user_id
    ), revoked AS (
      UPDATE refresh_tokens SET revoked_at = now()
      WHERE user_id IN (SELECT user_id FROM consumed) AND revoked_at IS NULL
    )
    UPDATE users SET password = ${passwordHash}, updated_at = now()
    WHERE id IN (SELECT user_id FROM consumed)
    RETURNING id
  `);
  return result.rows.length > 0;
}
