import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";

import { setTimeout as delay } from "node:timers/promises";
import * as argon2 from "argon2";

import { allowResetRequest, consumeReset, hasActiveReset, issueReset } from "../model/passwordReset.model.js";
import { getEmailConfig, sendPasswordReset } from "./email.service.js";
import { welcomeGuide } from "../content/welcome-guide.js";
import { AppError, HttpStatus } from "../errors/appError.js";
import { userModel } from "../model/user.model.js";
import { refreshTokenModel } from "../model/refreshToken.model.js";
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
  hashRefreshToken,
} from "../utils/token.utils.js";

import { REFRESH_COOKIE_MAX_AGE_MS } from "../utils/cookie.utils.js";

type AuthResult = {
  user: AuthUser;
  accessToken: string;
  refreshToken: string;
}

const MIN_PASSWORD_LENGTH = 8;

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

  async forgotPassword(address: string, ip: string) {
    const config = getEmailConfig();
    const started = Date.now();
    const email = normalizeEmail(address);
    const key = (value: string) => createHmac("sha256", this.jwtSecret).update(value).digest("hex");
    try {
      if (!await allowResetRequest(key("ip:" + ip), key("email:" + email))) return;
      const token = randomBytes(32).toString("base64url");
      const hash = createHash("sha256").update(token).digest("hex");
      if (!await issueReset(email, hash)) return;
      try {
        await sendPasswordReset(config, email, token);
      } catch (error) {
        // Never log the message, recipient or token, or expose account existence.
        console.error("Password reset email failed", error instanceof Error ? error.name : "UnknownError");
      }
    } finally {
      // Cover ordinary SES latency on the unknown-address and throttled paths too.
      await delay(Math.max(0, 1000 - (Date.now() - started)));
    }
  }

  async resetPassword(token: string, password: string) {
    if (password.length < MIN_PASSWORD_LENGTH) {
      throw new AppError(HttpStatus.BAD_REQUEST, `Password must be at least ${MIN_PASSWORD_LENGTH} characters long`);
    }
    const hash = createHash("sha256").update(token).digest("hex");
    // Avoid expensive Argon2 work for random tokens. Consumption rechecks expiry.
    if (!await hasActiveReset(hash) || !await consumeReset(hash, await this.passwordHasher.hash(password))) {
      throw new AppError(HttpStatus.BAD_REQUEST, "This reset link is invalid or expired. Request a new link.");
    }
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

  async createExtensionSession(userId: string, cookie: string | null): Promise<AuthResult> {
    return this.issueExtensionSession(cookie, userId);
  }

  async syncExtensionSession(cookie: string | null): Promise<AuthResult> {
    return this.issueExtensionSession(cookie, null);
  }

  private async issueExtensionSession(cookie: string | null, expectedUserId: string | null): Promise<AuthResult> {
    // A pre-reset access JWT must not be exchangeable for a new long-lived session.
    const session = cookie && await refreshTokenModel.findByHash(hashRefreshToken(cookie));
    if (!session || (expectedUserId !== null && session.userId !== expectedUserId) ||
      session.revokedAt || session.expiresAt.getTime() <= Date.now()) {
      throw new AppError(HttpStatus.UNAUTHORIZED, "Sign in again to connect the extension");
    }
    const user = await userModel.findById(session.userId);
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

