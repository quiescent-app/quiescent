import type { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PasswordResetModel } from "../../model/passwordReset.model.js";
import { RefreshTokenModel } from "../../model/refreshToken.model.js";
import { UserModel } from "../../model/user.model.js";
import { createTestDatabase } from "../database/database.js";

const databaseState = vi.hoisted(() => ({
  current: undefined as Record<PropertyKey, unknown> | undefined,
}));

vi.mock("../../db/client.js", () => ({
  database: new Proxy(
    {},
    {
      get(_target, property) {
        const current = databaseState.current;
        if (!current) throw new Error("Test database has not been initialized");
        const value = Reflect.get(current, property, current) as unknown;
        return typeof value === "function" ? value.bind(current) : value;
      },
    },
  ),
}));

describe("PasswordResetModel", () => {
  let client: PGlite;
  let resets: PasswordResetModel;
  let refreshTokens: RefreshTokenModel;
  let users: UserModel;

  beforeEach(async () => {
    const testDatabase = await createTestDatabase();
    client = testDatabase.client;
    databaseState.current = testDatabase.database as unknown as Record<PropertyKey, unknown>;
    resets = new PasswordResetModel();
    refreshTokens = new RefreshTokenModel();
    users = new UserModel();
  });

  afterEach(async () => {
    if (client) await client.close();
    databaseState.current = undefined;
  });

  it("allows only five requests for an email hash in a rolling hour", async () => {
    for (let count = 0; count < 5; count++) {
      await expect(resets.recordRequest("email-hash")).resolves.toBe(true);
    }
    await expect(resets.recordRequest("email-hash")).resolves.toBe(false);

    await client.query(
      "UPDATE password_reset_limits SET requested_at = ARRAY[now() - interval '61 minutes'] WHERE email_hash = $1",
      ["email-hash"],
    );
    await expect(resets.recordRequest("email-hash")).resolves.toBe(true);
  });

  it("replaces older links and consumes the newest link while revoking every session", async () => {
    const user = await users.create({ email: "reader@example.com", password: "old-hash" });
    const firstHash = "first-reset-hash";
    const newestHash = "newest-reset-hash";
    await resets.createOrReplace({
      userId: user.id,
      tokenHash: firstHash,
      expiresAt: new Date(Date.now() + 60_000),
    });
    await resets.createOrReplace({
      userId: user.id,
      tokenHash: newestHash,
      expiresAt: new Date(Date.now() + 60_000),
    });
    await refreshTokens.create({
      userId: user.id,
      familyId: "00000000-0000-4000-8000-000000000001",
      tokenHash: "web-session-hash",
      expiresAt: new Date(Date.now() + 60_000),
    });
    await refreshTokens.create({
      userId: user.id,
      familyId: "00000000-0000-4000-8000-000000000002",
      tokenHash: "extension-session-hash",
      expiresAt: new Date(Date.now() + 60_000),
    });

    await expect(resets.findByHash(firstHash)).resolves.toBeNull();
    await expect(resets.consumeAndResetPassword(newestHash, "new-hash")).resolves.toBe(user.email);
    await expect(resets.consumeAndResetPassword(newestHash, "another-hash")).resolves.toBeNull();
    await expect(users.findById(user.id)).resolves.toMatchObject({ password: "new-hash" });
    await expect(refreshTokens.findByHash("web-session-hash")).resolves.toMatchObject({
      revokedAt: expect.any(Date),
    });
    await expect(refreshTokens.findByHash("extension-session-hash")).resolves.toMatchObject({
      revokedAt: expect.any(Date),
    });
  });

  it("does not consume an expired reset token", async () => {
    const user = await users.create({ email: "reader@example.com", password: "old-hash" });
    await resets.createOrReplace({
      userId: user.id,
      tokenHash: "expired-reset-hash",
      expiresAt: new Date(Date.now() - 60_000),
    });

    await expect(resets.consumeAndResetPassword("expired-reset-hash", "new-hash")).resolves.toBeNull();
    await expect(users.findById(user.id)).resolves.toMatchObject({ password: "old-hash" });
  });
});
