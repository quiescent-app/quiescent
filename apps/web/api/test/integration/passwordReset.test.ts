import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { SESv2Client, type SendEmailCommand } from "@aws-sdk/client-sesv2";
import request from "supertest";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { createApp } from "../../app.js";
import { allowResetRequest } from "../../model/passwordReset.model.js";
import { passwordResetTokens } from "../../schema/passwordReset.schema.js";
import { refreshTokens } from "../../schema/refreshTokens.schema.js";
import { authService } from "../../service/auth.service.js";
import { createTestDatabase } from "../database/database.js";

const state = vi.hoisted(() => ({} as Awaited<ReturnType<typeof createTestDatabase>>));
vi.mock("../../db/client.js", () => state);
const origin = process.env["WEB_ORIGIN"] ?? "http://localhost:5173";
const email = "reader@example.com";
const app = request(createApp());
const post = (path: string) => app.post("/auth/" + path).set("Origin", origin);
const forgot = (address = email) => post("forgot-password").send({ email: address });
const reset = (token: string, password = "replacement") => post("reset-password").send({ token, password });

beforeAll(async () => {
  Object.assign(state, await createTestDatabase());
  vi.stubEnv("AWS_REGION", "us-east-2");
  vi.stubEnv("SES_FROM_EMAIL", "noreply@quiescent.app");
  vi.stubEnv("WEB_ORIGIN", origin);
  vi.stubEnv("AWS_ACCESS_KEY_ID", "test");
  vi.stubEnv("AWS_SECRET_ACCESS_KEY", "test");
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await state.client?.close();
});

it("can apply the migration over existing requests without clearing rate limits", async () => {
  const migration = await readFile(new URL("../../drizzle/0003_password-reset.sql", import.meta.url), "utf8");
  for (let i = 0; i < 3; i++) expect(await allowResetRequest("old-ip", "old-email")).toBe(true);
  await state.client.exec(migration);
  expect(await allowResetRequest("old-ip", "old-email")).toBe(false);
});

it("requires the web origin and validates recovery input", async () => {
  await app.post("/auth/forgot-password").send({ email }).expect(403);
  await forgot("invalid").expect(400);
  await reset("invalid").expect(400);
});

it("delivers only to registered users and consumes only the newest unexpired token once", async () => {
  const send = vi.spyOn(SESv2Client.prototype, "send").mockResolvedValue(undefined);
  const session = await authService.register({ email, password: "original" });
  const connect = () => post("extension-session")
    .set("Authorization", "Bearer " + session.accessToken)
    .set("Cookie", "quiescent_refresh=" + session.refreshToken)
    .send({ extensionId: "a".repeat(32) });
  await connect().expect(200);
  await forgot("unknown@example.com").expect(204);
  expect(send).not.toHaveBeenCalled();
  await forgot(" READER@example.com ").expect(204);
  const readToken = (index: number) => {
    const { input } = send.mock.calls[index]![0] as SendEmailCommand;
    expect(input.FromEmailAddress).toBe("noreply@quiescent.app");
    expect(input.Destination?.ToAddresses).toEqual([email]);
    const url = new URL(input.Content!.Simple!.Body!.Text!.Data!.split("\n\n")[1]!);
    expect(url.origin + url.pathname).toBe(origin + "/reset-password");
    expect(input.Content!.Simple!.Body!.Html!.Data).toContain(url.href);
    return url.hash.slice("#token=".length);
  };
  const first = readToken(0);
  const [row] = await state.database.select().from(passwordResetTokens);
  expect(row?.tokenHash).toBe(createHash("sha256").update(first).digest("hex"));
  await forgot().expect(204);
  await reset(first).expect(400);
  await state.database.update(passwordResetTokens).set({ expiresAt: new Date(0) });
  await reset(readToken(1)).expect(400);
  await forgot().expect(204);
  await forgot().expect(204);
  expect(send).toHaveBeenCalledTimes(3);
  const token = readToken(2);
  await reset(token, "short").expect(400);
  const results = await Promise.all([reset(token), reset(token)]);
  expect(results.map(r => r.status).sort()).toEqual([204, 400]);
  await reset(token).expect(400);
  const [used] = await state.database.select().from(passwordResetTokens);
  expect(used?.consumedAt).toBeInstanceOf(Date);
  await connect().expect(401);
  const sessions = await state.database.select().from(refreshTokens);
  expect(sessions).toHaveLength(2);
  expect(sessions.every(row => row.revokedAt)).toBe(true);
  await post("login").send({ email, password: "original" }).expect(401);
  await post("login").send({ email, password: "replacement" }).expect(200);
}, 20000);

it("limits a single IP across addresses and reopens expired windows", async () => {
  for (let i = 0; i < 20; i++) expect(await allowResetRequest("ip", "email" + i)).toBe(true);
  expect(await allowResetRequest("ip", "another")).toBe(false);
  await state.client.exec("UPDATE password_reset_limits SET requested_at = array_fill(now() - interval '16 minutes', ARRAY[20])");
  expect(await allowResetRequest("ip", "another")).toBe(true);
});

it("keeps delivery failures private and never logs the email or reset URL", async () => {
  const send = vi.spyOn(SESv2Client.prototype, "send").mockRejectedValue(new Error("sensitive detail"));
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const recipient = "delivery@example.com";
  await authService.register({ email: recipient, password: "original" });
  await forgot(recipient).expect(204);
  expect(send).toHaveBeenCalledOnce();
  expect(log.mock.calls).toEqual([["Password reset email failed", "Error"]]);
});
