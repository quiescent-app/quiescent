import type { RequestHandler } from "express";

import { AppError, HttpStatus } from "../errors/appError.js";
import { authService } from "../service/auth.service.js";
import {
  getClearExtensionRefreshCookieOptions,
  getClearRefreshCookieOptions,
  getExtensionRefreshCookieName,
  getExtensionRefreshCookieOptions,
  getRefreshCookieOptions,
  REFRESH_COOKIE_NAME,
} from "../utils/cookie.utils.js";
import { logAuthEvent } from "../utils/auth-event.utils.js";

type Credentials = { email: string; password: string };

export class AuthController {
  readonly signUp: RequestHandler = async (req, res) => {
    const { email, password } = req.body as Credentials;
    const result = await authService.register({ email, password });
    res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, getRefreshCookieOptions());
    res.status(HttpStatus.CREATED).json({ user: result.user, accessToken: result.accessToken });
  };

  readonly login: RequestHandler = async (req, res) => {
    const { email, password } = req.body as Credentials;
    const result = await authService.login({ email, password });
    res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, getRefreshCookieOptions());
    res.status(HttpStatus.OK).json({ user: result.user, accessToken: result.accessToken });
  };

  readonly refresh: RequestHandler = async (req, res) => {
    const { refreshToken } = req.body as { refreshToken: string };
    try {
      const result = await authService.refresh(refreshToken);
      res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, getRefreshCookieOptions());
      res.status(HttpStatus.OK).json({ user: result.user, accessToken: result.accessToken });
    } catch (error) {
      if (error instanceof AppError && error.statusCode === HttpStatus.UNAUTHORIZED) {
        res.clearCookie(REFRESH_COOKIE_NAME, getClearRefreshCookieOptions());
      }
      throw error;
    }
  };

  readonly logout: RequestHandler = async (req, res) => {
    const { refreshToken } = req.body as { refreshToken?: string };
    res.clearCookie(REFRESH_COOKIE_NAME, getClearRefreshCookieOptions());
    await authService.logout(refreshToken);
    res.status(HttpStatus.NO_CONTENT).end();
  };

  readonly requestPasswordReset: RequestHandler = async (req, res) => {
    const { email } = req.body as { email: string };
    await authService.requestPasswordReset(email);
    res.status(HttpStatus.OK).json({ message: "Check your email." });
  };

  readonly completePasswordReset: RequestHandler = async (req, res) => {
    const { token, password } = req.body as { token: string; password: string };
    const result = await authService.completePasswordReset(token, password);
    res.clearCookie(REFRESH_COOKIE_NAME, getClearRefreshCookieOptions());
    res.status(HttpStatus.OK).json(result);
  };

  readonly forgotPasswordClicked: RequestHandler = (_req, res) => {
    logAuthEvent({ event: "forgot_password_clicked" });
    res.status(HttpStatus.NO_CONTENT).end();
  };

  readonly extensionSession: RequestHandler = async (req, res) => {
    const result = await authService.createExtensionSession(res.locals.userId);
    const { extensionId } = req.body as { extensionId: string };
    res.cookie(getExtensionRefreshCookieName(extensionId), result.refreshToken, getExtensionRefreshCookieOptions());
    res.status(HttpStatus.OK).json({ user: result.user, accessToken: result.accessToken });
  };

  readonly extensionRefresh: RequestHandler = async (req, res) => {
    const { refreshToken } = req.body as { refreshToken: string };
    const cookieName = getExtensionRefreshCookieName(res.locals.extensionId);
    try {
      const result = await authService.refresh(refreshToken);
      res.cookie(cookieName, result.refreshToken, getExtensionRefreshCookieOptions());
      res.status(HttpStatus.OK).json({ user: result.user, accessToken: result.accessToken });
    } catch (error) {
      if (error instanceof AppError && error.statusCode === HttpStatus.UNAUTHORIZED) {
        res.clearCookie(cookieName, getClearExtensionRefreshCookieOptions());
      }
      throw error;
    }
  };
}

export const authController = new AuthController();
