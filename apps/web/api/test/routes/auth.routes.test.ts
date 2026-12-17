import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import type { RequestHandler } from "express";

import { createApp } from "../../app.js";
import { HttpStatus } from "../../errors/appError.js";
import { createAccessToken } from "../../utils/token.utils.js";

const authResult = {
  user: {
    id: "00000000-0000-4000-8000-000000000001",
    email: "reader@example.com",
    displayName: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  accessToken: "access-token",
};

const { authControllerMock } = vi.hoisted(() => {
  const result = {
    user: {
      id: "00000000-0000-4000-8000-000000000001",
      email: "reader@example.com",
      displayName: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
    accessToken: "access-token",
  };

  return {
    authControllerMock: {
      signUp: vi.fn<RequestHandler>((_req, res) => { res.status(201).json(result); }),
      login: vi.fn<RequestHandler>((_req, res) => { res.status(200).json(result); }),
      refresh: vi.fn<RequestHandler>((_req, res) => { res.status(200).json(result); }),
      logout: vi.fn<RequestHandler>((_req, res) => { res.status(204).end(); }),
      requestPasswordReset: vi.fn<RequestHandler>((_req, res) => {
        res.status(200).json({ message: "Check your email." });
      }),
      completePasswordReset: vi.fn<RequestHandler>((_req, res) => {
        res.status(200).json({ email: "reader@example.com" });
      }),
      forgotPasswordClicked: vi.fn<RequestHandler>((_req, res) => { res.status(204).end(); }),
      extensionSession: vi.fn<RequestHandler>((_req, res) => { res.status(200).json(result); }),
      extensionRefresh: vi.fn<RequestHandler>((_req, res) => { res.status(200).json(result); }),
    },
  };
});

vi.mock("../../controller/auth.controller.js", () => ({
  authController: authControllerMock,
}));

describe("authentication routes", () => {
  const webOrigin = "http://localhost:5173";
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.restoreAllMocks());

  async function send(
    path: string,
    body?: string,
    headers: Record<string, string> = {},
  ): Promise<request.Response> {
    return request(createApp())
      .post(path)
      .set({ "content-type": "application/json", ...headers })
      .send(body);
  }

  it("should dispatch valid sign-up credentials to the controller with status code 201", async () => {
    const response = await send(
      "/auth/sign-up",
      JSON.stringify({ email: "reader@example.com", password: "correct-password" }),
      { origin: webOrigin },
    );

    expect(response.status).toBe(HttpStatus.CREATED);
    expect(response.body).toEqual(authResult);
    expect(authControllerMock.signUp).toHaveBeenCalledOnce();
    expect(authControllerMock.signUp.mock.calls[0]?.[0].body).toEqual({
      email: "reader@example.com",
      password: "correct-password",
    });
  });

  it("should return status code 403 when sign-up comes from an untrusted origin", async () => {
    const response = await send(
      "/auth/sign-up",
      JSON.stringify({ email: "reader@example.com", password: "correct-password" }),
      { origin: "https://attacker.example" },
    );

    expect(response.status).toBe(HttpStatus.FORBIDDEN);
    expect(authControllerMock.signUp).not.toHaveBeenCalled();
  });

  it("should dispatch valid login credentials to the controller with status code 200", async () => {
    const response = await send(
      "/auth/login",
      JSON.stringify({ email: "reader@example.com", password: "correct-password" }),
      { origin: webOrigin },
    );

    expect(response.status).toBe(HttpStatus.OK);
    expect(response.body).toEqual(authResult);
    expect(authControllerMock.login).toHaveBeenCalledOnce();
    expect(authControllerMock.login.mock.calls[0]?.[0].body).toEqual({
      email: "reader@example.com",
      password: "correct-password",
    });
  });

  it("should return status code 403 when login comes from an untrusted origin", async () => {
    const response = await send(
      "/auth/login",
      JSON.stringify({ email: "reader@example.com", password: "correct-password" }),
      { origin: "https://attacker.example" },
    );

    expect(response.status).toBe(HttpStatus.FORBIDDEN);
    expect(authControllerMock.login).not.toHaveBeenCalled();
  });

  it("should dispatch a valid refresh token to the controller with status code 200", async () => {
    const response = await send(
      "/auth/refresh",
      JSON.stringify({ refreshToken: "ignored-body-token" }),
      { origin: webOrigin, cookie: "quiescent_refresh=old-refresh-token" },
    );

    expect(response.status).toBe(HttpStatus.OK);
    expect(authControllerMock.refresh).toHaveBeenCalledOnce();
    expect(authControllerMock.refresh.mock.calls[0]?.[0].body).toEqual({
      refreshToken: "old-refresh-token",
    });
  });

  it("should dispatch a valid logout token to the controller with status code 204", async () => {
    const response = await send(
      "/auth/logout",
      JSON.stringify({ refreshToken: "ignored-body-token" }),
      { origin: webOrigin, cookie: "quiescent_refresh=refresh-token" },
    );

    expect(response.status).toBe(HttpStatus.NO_CONTENT);
    expect(authControllerMock.logout).toHaveBeenCalledOnce();
    expect(authControllerMock.logout.mock.calls[0]?.[0].body).toEqual({
      refreshToken: "refresh-token",
    });
  });

  it("should return status code 403 when logout comes from an untrusted origin", async () => {
    const response = await send("/auth/logout", "{}", {
      origin: "https://attacker.example",
      cookie: "quiescent_refresh=refresh-token",
    });

    expect(response.status).toBe(HttpStatus.FORBIDDEN);
    expect(authControllerMock.logout).not.toHaveBeenCalled();
  });

  it("validates and dispatches reset requests without exposing account existence", async () => {
    const response = await send(
      "/auth/password-reset/request",
      JSON.stringify({ email: "reader@example.com" }),
      { origin: webOrigin },
    );
    const invalid = await send(
      "/auth/password-reset/request",
      JSON.stringify({ email: "not-an-email" }),
      { origin: webOrigin },
    );

    expect(response.status).toBe(HttpStatus.OK);
    expect(response.body).toEqual({ message: "Check your email." });
    expect(authControllerMock.requestPasswordReset.mock.calls[0]?.[0].body)
      .toEqual({ email: "reader@example.com" });
    expect(invalid.status).toBe(HttpStatus.BAD_REQUEST);
    expect(authControllerMock.requestPasswordReset).toHaveBeenCalledOnce();
  });

  it("validates and dispatches password reset completion", async () => {
    const response = await send(
      "/auth/password-reset/complete",
      JSON.stringify({ token: "reset-token", password: "new-password" }),
      { origin: webOrigin },
    );
    const invalid = await send(
      "/auth/password-reset/complete",
      JSON.stringify({ token: "", password: "new-password" }),
      { origin: webOrigin },
    );

    expect(response.status).toBe(HttpStatus.OK);
    expect(response.body).toEqual({ email: "reader@example.com" });
    expect(authControllerMock.completePasswordReset.mock.calls[0]?.[0].body)
      .toEqual({ token: "reset-token", password: "new-password" });
    expect(invalid.status).toBe(HttpStatus.BAD_REQUEST);
    expect(authControllerMock.completePasswordReset).toHaveBeenCalledOnce();
  });

  it("should reject refresh when the cookie is missing", async () => {
    const response = await send("/auth/refresh", "{}", { origin: webOrigin });

    expect(response.status).toBe(HttpStatus.UNAUTHORIZED);
    expect(authControllerMock.refresh).not.toHaveBeenCalled();
  });

  it("should return status code 403 when cookie refresh comes from an untrusted origin", async () => {
    const response = await send("/auth/refresh", "{}", {
      origin: "https://attacker.example",
      cookie: "quiescent_refresh=refresh-token",
    });

    expect(response.status).toBe(HttpStatus.FORBIDDEN);
    expect(authControllerMock.refresh).not.toHaveBeenCalled();
  });

  it("reads the extension refresh cookie only for an extension origin", async () => {
    const extensionId = "a".repeat(32);
    const origin = `chrome-extension://${extensionId}`;
    const response = await send("/auth/extension-refresh", "{}", {
      origin,
      cookie: `quiescent_refresh=web-token; quiescent_extension_refresh_${extensionId}=extension-token`,
    });

    expect(response.status).toBe(HttpStatus.OK);
    expect(authControllerMock.extensionRefresh.mock.calls[0]?.[0].body).toEqual({
      refreshToken: "extension-token",
    });
  });

  it("rejects extension refresh with the web cookie or a web origin", async () => {
    const extensionId = "a".repeat(32);
    const origin = `chrome-extension://${extensionId}`;
    const missing = await send("/auth/extension-refresh", "{}", {
      origin,
      cookie: "quiescent_refresh=web-token",
    });
    const wrongOrigin = await send("/auth/extension-refresh", "{}", {
      origin: webOrigin,
      cookie: `quiescent_extension_refresh_${extensionId}=extension-token`,
    });

    expect(missing.status).toBe(HttpStatus.UNAUTHORIZED);
    expect(wrongOrigin.status).toBe(HttpStatus.FORBIDDEN);
    expect(authControllerMock.extensionRefresh).not.toHaveBeenCalled();
  });

  it("does not use another extension's refresh cookie", async () => {
    const requestedId = "a".repeat(32);
    const otherId = "b".repeat(32);
    const response = await send("/auth/extension-refresh", "{}", {
      origin: `chrome-extension://${requestedId}`,
      cookie: `quiescent_extension_refresh_${otherId}=other-token`,
    });

    expect(response.status).toBe(HttpStatus.UNAUTHORIZED);
    expect(authControllerMock.extensionRefresh).not.toHaveBeenCalled();
  });

  it("requires a valid extension ID when creating an extension session", async () => {
    const accessToken = await createAccessToken(authResult.user.id);
    const extensionId = "a".repeat(32);
    const valid = await send("/auth/extension-session", JSON.stringify({ extensionId }), {
      authorization: `Bearer ${accessToken}`,
      origin: webOrigin,
    });

    const invalid = await send("/auth/extension-session", JSON.stringify({ extensionId: "wrong" }), {
      authorization: `Bearer ${accessToken}`,
      origin: webOrigin,
    });

    expect(valid.status).toBe(HttpStatus.OK);
    expect(authControllerMock.extensionSession.mock.calls[0]?.[0].body).toEqual({ extensionId });
    expect(invalid.status).toBe(HttpStatus.BAD_REQUEST);
    expect(authControllerMock.extensionSession).toHaveBeenCalledOnce();
  });

  it("should return status code 400 without calling the controller when the JSON body is malformed", async () => {
    const malformed = await send("/auth/sign-up", "{");

    expect(malformed.status).toBe(HttpStatus.BAD_REQUEST);
    expect(malformed.body).toEqual({
      error: { message: "Request body must contain valid JSON" },
    });
    expect(authControllerMock.signUp).not.toHaveBeenCalled();
  });

  it("should return status code 400 without calling the controller when sign-up receives an invalid email", async () => {
    const invalid = await send(
      "/auth/sign-up",
      JSON.stringify({ email: "nope", password: "password" }),
      { origin: webOrigin },
    );

    expect(invalid.status).toBe(HttpStatus.BAD_REQUEST);
    expect(invalid.body).toEqual({ error: { message: "A valid email is required" } });
    expect(authControllerMock.signUp).not.toHaveBeenCalled();
  });

  it("should return status code 400 without calling the controller when a refresh request omits its token", async () => {
    const missing = await send("/auth/refresh", JSON.stringify({}), { origin: webOrigin });

    expect(missing.status).toBe(HttpStatus.UNAUTHORIZED);
    expect(missing.body).toEqual({ error: { message: "Invalid or expired refresh token" } });
    expect(authControllerMock.refresh).not.toHaveBeenCalled();
  });

  it("should return status code 413 when the JSON request body exceeds the size limit", async () => {
    const response = await send(
      "/auth/login",
      JSON.stringify({ extra: "x".repeat(17 * 1024) }),
    );

    expect(response.status).toBe(HttpStatus.PAYLOAD_TOO_LARGE);
    expect(response.body).toEqual({ error: { message: "Request body is too large" } });
    expect(authControllerMock.login).not.toHaveBeenCalled();
  });

  it("should return status code 415 when the request uses an unsupported content encoding", async () => {
    const response = await send(
      "/auth/login",
      JSON.stringify({ email: "reader@example.com", password: "correct-password" }),
      { "content-encoding": "compress" },
    );

    expect(response.status).toBe(HttpStatus.UNSUPPORTED_MEDIA_TYPE);
    expect(response.body).toEqual({ error: { message: "Unsupported request encoding" } });
    expect(authControllerMock.login).not.toHaveBeenCalled();
  });
});

