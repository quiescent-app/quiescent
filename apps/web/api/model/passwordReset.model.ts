import { sql } from "drizzle-orm";
import { database } from "../db/client.js";

export const RESET_MINUTES = 15;

// The existing email_hash column stores domain-separated HMACs for both limits.
// Keep only the last N accepted times. A full window can advance once its
// oldest request expires. ON CONFLICT serializes competing updates per key.
export async function allowResetRequest(ipKey: string, emailKey: string) {
  const capacity = sql`CASE WHEN limits.email_hash = ${ipKey} THEN 20 ELSE 3 END`;
  const result = await database.execute(sql`
    WITH cleanup AS (
      DELETE FROM password_reset_limits
      WHERE email_hash NOT IN (${ipKey}, ${emailKey})
        AND NOT (now() - interval '15 minutes' < ANY(requested_at))
    ), accepted AS (
      INSERT INTO password_reset_limits AS limits (email_hash, requested_at)
      VALUES (${ipKey}, ARRAY[now()]), (${emailKey}, ARRAY[now()])
      ON CONFLICT (email_hash) DO UPDATE SET
        requested_at = array_append(
          limits.requested_at[cardinality(limits.requested_at) - ${capacity} + 2:],
          now()
        )
      WHERE cardinality(limits.requested_at) < ${capacity}
         OR limits.requested_at[1] <= now() - interval '15 minutes'
      RETURNING email_hash
    )
    SELECT email_hash FROM accepted
  `);
  return result.rows.length === 2;
}

export async function issueReset(email: string, hash: string) {
  const result = await database.execute(sql`
    INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
    SELECT id, ${hash}, now() + ${RESET_MINUTES} * interval '1 minute'
    FROM users WHERE email = ${email}
    ON CONFLICT (user_id) DO UPDATE SET
      token_hash = excluded.token_hash, expires_at = excluded.expires_at,
      created_at = now(), consumed_at = NULL
    RETURNING user_id
  `);
  return result.rows.length > 0;
}

export async function hasActiveReset(hash: string) {
  const result = await database.execute(sql`
    SELECT 1 FROM password_reset_tokens WHERE token_hash = ${hash} AND expires_at > now() AND consumed_at IS NULL
  `);
  return result.rows.length > 0;
}

// Neon HTTP runs this as one atomic statement. Only one concurrent submission can win.
export async function consumeReset(hash: string, passwordHash: string) {
  const result = await database.execute(sql`
    WITH consumed AS (
      UPDATE password_reset_tokens SET consumed_at = now()
      WHERE token_hash = ${hash} AND expires_at > now() AND consumed_at IS NULL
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
