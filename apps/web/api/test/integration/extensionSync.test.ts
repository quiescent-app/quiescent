import request from "supertest";
import { afterEach, expect, it, vi } from "vitest";
import { createApp } from "../../app.js";
import { authService } from "../../service/auth.service.js";
import { createTestDatabase } from "../database/database.js";

const state = vi.hoisted(() => ({} as Awaited<ReturnType<typeof createTestDatabase>>));
vi.mock("../../db/client.js", () => state);
const id = "a".repeat(32);
const origin = "chrome-extension://" + id;
const app = request(createApp());
const sync = () => app.post("/auth/extension-sync").set("Origin", origin);

afterEach(() => vi.unstubAllEnvs());

it("requires the configured extension origin even with a supplied extension ID", async () => {
  vi.stubEnv("CHROME_EXTENSION_ID", "");
  await sync().expect(403);
  vi.stubEnv("CHROME_EXTENSION_ID", id);
  for (const other of ["http://localhost:5173", "chrome-extension://" + "b".repeat(32)]) {
    await app.post("/auth/extension-sync").set("Origin", other).send({ extensionId: id }).expect(403);
  }
  await app.post("/auth/extension-sync").expect(403);
  await sync().expect(401);
  await app.options("/auth/extension-sync").set("Origin", origin)
    .expect("Access-Control-Allow-Origin", origin).expect(204);
});

it("creates an independent extension session without rotating the web cookie", async () => {
  vi.stubEnv("CHROME_EXTENSION_ID", id);
  Object.assign(state, await createTestDatabase());
  try {
    const session = await authService.register({ email: "reader@example.com", password: "password" });
    const cookie = "quiescent_refresh=" + session.refreshToken;
    const result = await sync().set("Cookie", cookie).expect(200);
    expect(result.body.user.email).toBe(session.user.email);
    expect(result.body.accessToken).toBeTruthy();
    expect(result.body.refreshToken).toBeUndefined();
    const extensionCookie = result.headers["set-cookie"]![0]!;
    expect(extensionCookie).toContain("quiescent_extension_refresh_" + id + "=");
    expect(extensionCookie).toContain("HttpOnly");
    await authService.refresh(session.refreshToken);
    await sync().set("Cookie", cookie).expect(401);
    await app.post("/auth/extension-refresh").set("Origin", origin)
      .set("Cookie", extensionCookie.split(";")[0]!).expect(200);
  } finally {
    await state.client.close();
  }
});
