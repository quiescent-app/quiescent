import { createHmac, randomBytes, randomUUID } from "node:crypto";

import * as argon2 from "argon2";

import { welcomeGuide } from "../content/welcome-guide.js";
import { AppError, HttpStatus } from "../errors/appError.js";
import { userModel } from "../model/user.model.js";
import { refreshTokenModel } from "../model/refreshToken.model.js";
import { passwordResetModel } from "../model/passwordReset.model.js";
import type { User, AuthUser } from "../schema/user.schema.js";
import {
  isEmailUniqueViolation,
  normalizeEmail,
  toAuthUser,
} from "../utils/auth.utils.js";
import { sanitizeReaderHtml } from "../utils/reader.utils.js";
import {
  createAccessToken,
  createRefreshToken,
  getJwtSecret,
  hashPasswordResetToken,
  hashRefreshToken,
} from "../utils/token.utils.js";
import { getWebOrigin } from "../utils/web-origin.js";
import { logAuthEvent } from "../utils/auth-event.utils.js";
import { passwordResetEmailSender } from "./passwordResetEmail.service.js";

import { REFRESH_COOKIE_MAX_AGE_MS } from "../utils/cookie.utils.js";

type AuthResult = {
  user: AuthUser;
  accessToken: string;
  refreshToken: string;
}

const MIN_PASSWORD_LENGTH = 8;
const PASSWORD_RESET_TOKEN_LIFETIME_MS = 30 * 60 * 1000;

export interface PasswordHasher {
  hash(password: string): Promise<string>;
  verify(hash: string, password: string): Promise<boolean>;
}

export class AuthService {
  private readonly jwtSecret = getJwtSecret();
  private readonly passwordHasher: PasswordHasher = {
    hash: (password) => argon2.hash(password, { type: argon2.argon2id }),
    verify: (hash, password) => argon2.verify(hash, password),
  };

  async register(input: { email: string; password: string }): Promise<AuthResult> {
    if (input.password.length < MIN_PASSWORD_LENGTH) {
      throw new AppError(
        HttpStatus.BAD_REQUEST,
        `Password must be at least ${MIN_PASSWORD_LENGTH} characters long`,
      );
    }

    const email = normalizeEmail(input.email);
    const password = await this.passwordHasher.hash(input.password);

    let user: User;
    try {
      user = await userModel.createWithArticle({ email, password }, {
        ...welcomeGuide,
        content: sanitizeReaderHtml(welcomeGuide.content),
      });
    } catch (error) {
      if (isEmailUniqueViolation(error)) {
        throw new AppError(HttpStatus.CONFLICT, "An account with this email already exists");
      }
      throw error;
    }

    return this.createAuthResult(user, randomUUID());
  }

  async login(input: { email: string; password: string }): Promise<AuthResult> {
    const email = normalizeEmail(input.email);
    const user = await userModel.findByEmail(email);

    if (!user || !(await this.passwordHasher.verify(user.password, input.password))) {
      throw new AppError(HttpStatus.UNAUTHORIZED, "Invalid email or password");
    }

    return this.createAuthResult(user, randomUUID());
  }

  async refresh(refreshToken: string): Promise<AuthResult> {
    const oldHash = hashRefreshToken(refreshToken);
    const existing = await refreshTokenModel.findByHash(oldHash);

    if (!existing || existing.expiresAt.getTime() <= Date.now()) {
      throw new AppError(HttpStatus.UNAUTHORIZED, "Invalid or expired refresh token");
    }

    if (existing.revokedAt) {
      await refreshTokenModel.revokeFamily(existing.familyId);
      throw new AppError(HttpStatus.UNAUTHORIZED, "Invalid or expired refresh token");
    }

    const user = await userModel.findById(existing.userId);
    if (!user) {
      throw new AppError(HttpStatus.UNAUTHORIZED, "Invalid or expired refresh token");
    }

    const accessToken = await createAccessToken(existing.userId, this.jwtSecret);
    const replacementToken = createRefreshToken();
    const rotated = await refreshTokenModel.rotate(
      oldHash,
      hashRefreshToken(replacementToken),
      new Date(Date.now() + REFRESH_COOKIE_MAX_AGE_MS),
    );

    if (!rotated) {
      const latest = await refreshTokenModel.findByHash(oldHash);
      if (latest?.revokedAt) {
        await refreshTokenModel.revokeFamily(latest.familyId);
      }
      throw new AppError(HttpStatus.UNAUTHORIZED, "Invalid or expired refresh token");
    }

    return {
      user: toAuthUser(user),
      accessToken,
      refreshToken: replacementToken,
    };
  }

  async logout(refreshToken: string | undefined): Promise<void> {
    if (!refreshToken) return;

    const token = await refreshTokenModel.findByHash(hashRefreshToken(refreshToken));
    if (token) await refreshTokenModel.revokeFamily(token.familyId);
  }

  async requestPasswordReset(emailInput: string): Promise<void> {
    const email = normalizeEmail(emailInput);
    const emailHash = createHmac("sha256", this.jwtSecret).update(email).digest("hex");
    const allowed = await passwordResetModel.recordRequest(emailHash);

    if (!allowed) {
      logAuthEvent({ event: "password_reset_failed", reason: "rate_limited" });
      throw new AppError(HttpStatus.TOO_MANY_REQUESTS, "Try again later.");
    }

    logAuthEvent({ event: "password_reset_requested" });
    const user = await userModel.findByEmail(email);
    if (!user) return;

    const token = randomBytes(32).toString("base64url");
    const tokenHash = hashPasswordResetToken(token);
    await passwordResetModel.createOrReplace({
      userId: user.id,
      tokenHash,
      expiresAt: new Date(Date.now() + PASSWORD_RESET_TOKEN_LIFETIME_MS),
    });

    const resetUrl = new URL("/reset-password/confirm", getWebOrigin());
    resetUrl.searchParams.set("token", token);
    try {
      await passwordResetEmailSender.send(email, resetUrl.toString());
    } catch {
      await passwordResetModel.deleteByHash(tokenHash);
      logAuthEvent({ event: "password_reset_failed", reason: "email_delivery" });
    }
  }

  async completePasswordReset(token: string, newPassword: string): Promise<{ email: string }> {
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      logAuthEvent({ event: "password_reset_failed", reason: "weak_password" });
      throw new AppError(
        HttpStatus.BAD_REQUEST,
        `Password must be at least ${MIN_PASSWORD_LENGTH} characters long`,
      );
    }

    const tokenHash = hashPasswordResetToken(token);
    const resetToken = await passwordResetModel.findByHash(tokenHash);
    if (!resetToken) {
      logAuthEvent({ event: "password_reset_failed", reason: "invalid_token" });
      throw new AppError(HttpStatus.BAD_REQUEST, "Reset link is invalid or expired");
    }
    if (resetToken.consumedAt) {
      logAuthEvent({ event: "password_reset_failed", reason: "already_used" });
      throw new AppError(HttpStatus.BAD_REQUEST, "Reset link is invalid or expired");
    }
    if (resetToken.expiresAt.getTime() <= Date.now()) {
      logAuthEvent({ event: "password_reset_failed", reason: "expired" });
      throw new AppError(HttpStatus.BAD_REQUEST, "Reset link is invalid or expired");
    }

    const passwordHash = await this.passwordHasher.hash(newPassword);
    const email = await passwordResetModel.consumeAndResetPassword(tokenHash, passwordHash);
    if (!email) {
      logAuthEvent({
        event: "password_reset_failed",
        reason: resetToken.expiresAt.getTime() <= Date.now() ? "expired" : "already_used",
      });
      throw new AppError(HttpStatus.BAD_REQUEST, "Reset link is invalid or expired");
    }

    logAuthEvent({ event: "password_reset_completed" });
    return { email };
  }

  async createExtensionSession(userId: string): Promise<AuthResult> {
    const user = await userModel.findById(userId);
    if (!user) throw new AppError(HttpStatus.UNAUTHORIZED, "Authentication required");
    return this.createAuthResult(user, randomUUID());
  }

  private async createAuthResult(
    user: User,
    familyId: string,
  ): Promise<AuthResult> {
    const accessToken = await createAccessToken(user.id, this.jwtSecret);
    const refreshToken = createRefreshToken();

    await refreshTokenModel.create({
      userId: user.id,
      familyId,
      tokenHash: hashRefreshToken(refreshToken),
      expiresAt: new Date(Date.now() + REFRESH_COOKIE_MAX_AGE_MS),
    });

    return { user: toAuthUser(user), accessToken, refreshToken };
  }
}

export const authService = new AuthService();

