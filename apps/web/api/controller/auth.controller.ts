import type { RequestHandler } from "express";

import { AppError, HttpStatus } from "../errors/appError.js";
import { authService } from "../service/auth.service.js";
import {
  getClearExtensionRefreshCookieOptions,
  getClearRefreshCookieOptions,
  getExtensionRefreshCookieName,
  getExtensionRefreshCookieOptions,
  getRefreshCookieOptions,
  readRefreshCookie,
  REFRESH_COOKIE_NAME,
} from "../utils/cookie.utils.js";

type Credentials = { email: string; password: string };

export class AuthController {
  readonly signUp: RequestHandler = async (req, res) => {
    const { email, password } = req.body as Credentials;
    const result = await authService.register({ email, password });
    res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, getRefreshCookieOptions());
    res.status(HttpStatus.CREATED).json({ user: result.user, accessToken: result.accessToken });
  };

  readonly forgotPassword: RequestHandler = async (req, res) => {
    await authService.forgotPassword(req.body.email, req.ip ?? "unknown");
    res.status(HttpStatus.NO_CONTENT).end();
  };

  readonly resetPassword: RequestHandler = async (req, res) => {
    await authService.resetPassword(req.body.token, req.body.password);
    res.clearCookie(REFRESH_COOKIE_NAME, getClearRefreshCookieOptions());
    res.status(HttpStatus.NO_CONTENT).end();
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

  readonly extensionSession: RequestHandler = async (req, res) => {
    const result = await authService.createExtensionSession(
      res.locals.userId, readRefreshCookie(req.headers?.cookie),
    );
    const { extensionId } = req.body as { extensionId: string };
    res.cookie(getExtensionRefreshCookieName(extensionId), result.refreshToken, getExtensionRefreshCookieOptions());
    res.status(HttpStatus.OK).json({ user: result.user, accessToken: result.accessToken });
  };

  readonly extensionSync: RequestHandler = async (req, res) => {
    const result = await authService.syncExtensionSession(readRefreshCookie(req.headers.cookie));
    res.cookie(getExtensionRefreshCookieName(res.locals.extensionId), result.refreshToken, getExtensionRefreshCookieOptions());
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
