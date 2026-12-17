import type { Request, Response } from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { authController } from "../../controller/auth.controller.js";
import { AppError, HttpStatus } from "../../errors/appError.js";
import { authService } from "../../service/auth.service.js";

const authResult = {
  user: {
    id: "00000000-0000-4000-8000-000000000001",
    email: "reader@example.com",
    displayName: null,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  },
  accessToken: "access-token",
  refreshToken: "refresh-token",
} as Awaited<ReturnType<typeof authService.register>>;

function makeRequest(body: unknown): Request {
  return { body } as Request;
}

function makeResponse(): Response {
  return {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
    end: vi.fn().mockReturnThis(),
    cookie: vi.fn().mockReturnThis(),
    clearCookie: vi.fn().mockReturnThis(),
  } as unknown as Response;
}

describe("AuthController", () => {
  beforeEach(() => vi.stubEnv("API_BASE_PATH", ""));
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("should register credentials and return status code 201 with session data", async () => {
    const register = vi.spyOn(authService, "register").mockResolvedValue(authResult);
    const response = makeResponse();

    await authController.signUp(
      makeRequest({ email: "reader@example.com", password: "correct-password" }),
      response,
      vi.fn(),
    );

    expect(register).toHaveBeenCalledWith({
      email: "reader@example.com",
      password: "correct-password",
    });
    expect(response.status).toHaveBeenCalledWith(HttpStatus.CREATED);
    expect(response.cookie).toHaveBeenCalledWith("quiescent_refresh", "refresh-token", {
      httpOnly: true,
      secure: false,
      sameSite: "lax",
      path: "/auth",
      maxAge: 30 * 24 * 60 * 60 * 1000,
    });
    expect(response.json).toHaveBeenCalledWith({
      user: authResult.user,
      accessToken: authResult.accessToken,
    });
  });

  it("should log in credentials and return status code 200 with session data", async () => {
    const login = vi.spyOn(authService, "login").mockResolvedValue(authResult);
    const response = makeResponse();

    await authController.login(
      makeRequest({ email: "reader@example.com", password: "correct-password" }),
      response,
      vi.fn(),
    );

    expect(login).toHaveBeenCalledWith({
      email: "reader@example.com",
      password: "correct-password",
    });
    expect(response.status).toHaveBeenCalledWith(HttpStatus.OK);
    expect(response.cookie).toHaveBeenCalledWith("quiescent_refresh", "refresh-token", {
      httpOnly: true,
      secure: false,
      sameSite: "lax",
      path: "/auth",
      maxAge: 30 * 24 * 60 * 60 * 1000,
    });
    expect(response.json).toHaveBeenCalledWith({
      user: authResult.user,
      accessToken: authResult.accessToken,
    });
  });

  it("should refresh a session and return status code 200 with replacement session data", async () => {
    const refresh = vi.spyOn(authService, "refresh").mockResolvedValue(authResult);
    const response = makeResponse();

    await authController.refresh(
      makeRequest({ refreshToken: "old-refresh-token" }),
      response,
      vi.fn(),
    );

    expect(refresh).toHaveBeenCalledWith("old-refresh-token");
    expect(response.status).toHaveBeenCalledWith(HttpStatus.OK);
    expect(response.cookie).toHaveBeenCalledWith("quiescent_refresh", "refresh-token", {
      httpOnly: true,
      secure: false,
      sameSite: "lax",
      path: "/auth",
      maxAge: 30 * 24 * 60 * 60 * 1000,
    });
    expect(response.json).toHaveBeenCalledWith({
      user: authResult.user,
      accessToken: authResult.accessToken,
    });
  });

  it("should clear the refresh cookie when refresh returns an invalid-token error", async () => {
    const invalidToken = new AppError(HttpStatus.UNAUTHORIZED, "Invalid refresh token");
    vi.spyOn(authService, "refresh").mockRejectedValue(invalidToken);
    const response = makeResponse();

    await expect(authController.refresh(
      makeRequest({ refreshToken: "expired-token" }),
      response,
      vi.fn(),
    )).rejects.toBe(invalidToken);

    expect(response.clearCookie).toHaveBeenCalledWith("quiescent_refresh", {
      httpOnly: true,
      secure: false,
      sameSite: "lax",
      path: "/auth",
    });
  });

  it("should log out and return status code 204 with no content", async () => {
    const logout = vi.spyOn(authService, "logout").mockResolvedValue(undefined);
    const response = makeResponse();

    await authController.logout(
      makeRequest({ refreshToken: "refresh-token" }),
      response,
      vi.fn(),
    );

    expect(logout).toHaveBeenCalledWith("refresh-token");
    expect(response.clearCookie).toHaveBeenCalledWith("quiescent_refresh", {
      httpOnly: true,
      secure: false,
      sameSite: "lax",
      path: "/auth",
    });
    expect(response.status).toHaveBeenCalledWith(HttpStatus.NO_CONTENT);
    expect(response.end).toHaveBeenCalledOnce();
  });

  it("requests password reset without identifying whether an account exists", async () => {
    const requestPasswordReset = vi.spyOn(authService, "requestPasswordReset").mockResolvedValue(undefined);
    const response = makeResponse();

    await authController.requestPasswordReset(
      makeRequest({ email: "reader@example.com" }),
      response,
      vi.fn(),
    );

    expect(requestPasswordReset).toHaveBeenCalledWith("reader@example.com");
    expect(response.status).toHaveBeenCalledWith(HttpStatus.OK);
    expect(response.json).toHaveBeenCalledWith({ message: "Check your email." });
  });

  it("completes password reset without returning a session", async () => {
    const completePasswordReset = vi.spyOn(authService, "completePasswordReset").mockResolvedValue({
      email: "reader@example.com",
    });
    const response = makeResponse();

    await authController.completePasswordReset(
      makeRequest({ token: "reset-token", password: "new-password" }),
      response,
      vi.fn(),
    );

    expect(completePasswordReset).toHaveBeenCalledWith("reset-token", "new-password");
    expect(response.status).toHaveBeenCalledWith(HttpStatus.OK);
    expect(response.json).toHaveBeenCalledWith({ email: "reader@example.com" });
    expect(response.cookie).not.toHaveBeenCalled();
    expect(response.clearCookie).toHaveBeenCalledWith("quiescent_refresh", {
      httpOnly: true,
      secure: false,
      sameSite: "lax",
      path: "/auth",
    });
  });

  it("records the forgot-password click without request data", async () => {
    const logEvent = vi.spyOn(console, "info").mockImplementation(() => {});
    const response = makeResponse();

    await authController.forgotPasswordClicked(makeRequest({}), response, vi.fn());

    expect(logEvent).toHaveBeenCalledWith(JSON.stringify({ event: "forgot_password_clicked" }));
    expect(response.status).toHaveBeenCalledWith(HttpStatus.NO_CONTENT);
  });

  it("should clear the refresh cookie even when logout revocation fails", async () => {
    vi.spyOn(authService, "logout").mockRejectedValue(new Error("database unavailable"));
    const response = makeResponse();

    await expect(authController.logout(
      makeRequest({ refreshToken: "refresh-token" }),
      response,
      vi.fn(),
    )).rejects.toThrow("database unavailable");

    expect(response.clearCookie).toHaveBeenCalledOnce();
  });

  it("sets a separate HttpOnly cookie for the extension without returning its refresh token", async () => {
    vi.spyOn(authService, "createExtensionSession").mockResolvedValue(authResult);
    const response = makeResponse();
    response.locals = { userId: authResult.user.id };
    const extensionId = "a".repeat(32);

    await authController.extensionSession(makeRequest({ extensionId }), response, vi.fn());

    expect(response.cookie).toHaveBeenCalledWith(`quiescent_extension_refresh_${extensionId}`, "refresh-token", {
      httpOnly: true,
      secure: false,
      sameSite: "lax",
      path: "/auth/extension-refresh",
      maxAge: 30 * 24 * 60 * 60 * 1000,
    });
    expect(response.json).toHaveBeenCalledWith({
      user: authResult.user,
      accessToken: authResult.accessToken,
    });
  });

  it("rotates the extension cookie on refresh", async () => {
    vi.spyOn(authService, "refresh").mockResolvedValue(authResult);
    const response = makeResponse();
    const extensionId = "a".repeat(32);
    response.locals = { extensionId };

    await authController.extensionRefresh(
      makeRequest({ refreshToken: "old-extension-token" }),
      response,
      vi.fn(),
    );

    expect(authService.refresh).toHaveBeenCalledWith("old-extension-token");
    expect(response.cookie).toHaveBeenCalledWith(
      `quiescent_extension_refresh_${extensionId}`,
      "refresh-token",
      expect.objectContaining({ httpOnly: true, path: "/auth/extension-refresh" }),
    );
    expect(response.json).toHaveBeenCalledWith({
      user: authResult.user,
      accessToken: authResult.accessToken,
    });
  });

  it("clears only the extension cookie when extension refresh is rejected", async () => {
    const invalidToken = new AppError(HttpStatus.UNAUTHORIZED, "Invalid refresh token");
    vi.spyOn(authService, "refresh").mockRejectedValue(invalidToken);
    const response = makeResponse();
    const extensionId = "a".repeat(32);
    response.locals = { extensionId };

    await expect(authController.extensionRefresh(
      makeRequest({ refreshToken: "expired-token" }),
      response,
      vi.fn(),
    )).rejects.toBe(invalidToken);

    expect(response.clearCookie).toHaveBeenCalledWith(
      `quiescent_extension_refresh_${extensionId}`,
      expect.objectContaining({ httpOnly: true, path: "/auth/extension-refresh" }),
    );
  });
});
