import { NeonDbError } from "@neondatabase/serverless";
import { DrizzleQueryError } from "drizzle-orm/errors";

import { AppError, HttpStatus } from "../errors/appError.js";
import { articleModel } from "../model/article.model.js";
import { readerResourceModel } from "../model/readerResource.model.js";
import type { ReaderResource } from "../schema/readerResource.schema.js";

export interface CreateReaderResourceRequest {
  url: string;
  title: string;
}

function normalizeReaderUrl(value: string): URL {
  try {
    if (typeof value !== "string") throw new Error("Invalid URL");
    const url = new URL(value);
    if ((url.protocol !== "http:" && url.protocol !== "https:") || url.username || url.password) {
      throw new Error("Invalid URL");
    }
    url.hash = "";
    return url;
  } catch {
    throw new AppError(HttpStatus.BAD_REQUEST, "Resource URL must be a valid HTTP or HTTPS URL without credentials");
  }
}

export function requireSavedContent(content: string | null | undefined): string {
  if (!content?.trim()) {
    throw new AppError(HttpStatus.CONFLICT, "This saved item doesn’t have a text copy to read here.", "article_content_not_saved");
  }
  return content;
}

export class ReaderResourceService {
  async create(userId: string, input: CreateReaderResourceRequest) {
    const url = normalizeReaderUrl(input.url);
    if (typeof input.title !== "string" || !input.title.trim()) {
      throw new AppError(HttpStatus.BAD_REQUEST, "Resource title must not be empty");
    }

    try {
      return await readerResourceModel.create({ userId }, {
        sourceType: "url",
        url: url.toString(),
        sourceDomain: url.hostname,
        title: input.title.trim(),
      });
    } catch (error) {
      const cause = error instanceof DrizzleQueryError ? error.cause : error;
      if (cause instanceof NeonDbError && cause.code === "23505" && cause.constraint === "reader_user_url_unique") {
        throw new AppError(HttpStatus.CONFLICT, "Reader resource already exists");
      }
      throw error;
    }
  }

  async resolveUrl(userId: string, input: CreateReaderResourceRequest & { content: string }) {
    const url = normalizeReaderUrl(input.url);
    const result = await readerResourceModel.resolveUrl({ userId }, {
      url: url.toString(), sourceDomain: url.hostname, title: input.title.trim(), content: input.content,
    });
    if (!result) throw new AppError(HttpStatus.CONFLICT, "Reader resource could not be resolved");
    return result;
  }

  async resolveSavedResource(userId: string, url: string, snapshot?: { title: string; content: string }) {
    if (snapshot) return this.resolveUrl(userId, { url, ...snapshot });

    const normalized = normalizeReaderUrl(url).toString();
    const existing = await readerResourceModel.findByUrl({ userId }, normalized);
    if (existing?.content?.trim()) return { resource: existing, created: false };
    const article = await articleModel.findByUrl(normalized, userId);
    const title = existing?.title ?? article?.title;
    if (!title) throw new AppError(HttpStatus.NOT_FOUND, "Saved article not found");
    return this.resolveUrl(userId, {
      url: normalized, title, content: requireSavedContent(article?.content),
    });
  }

  async findById(userId: string, id: string) {
    const resource = await readerResourceModel.findById({ userId }, id);
    if (!resource) throw new AppError(HttpStatus.NOT_FOUND, "Reader resource not found");
    return resource;
  }

  async list(userId: string, status: string) {
    return readerResourceModel.list({ userId }, this.validateStatus(status));
  }

  async delete(userId: string, id: string): Promise<boolean> {
    const deleted = await readerResourceModel.delete({ userId }, id);
    if (!deleted) throw new AppError(HttpStatus.NOT_FOUND, "Reader resource not found");
    return deleted;
  }

  async setStatus(userId: string, id: string, status: string) {
    const nextStatus = this.validateStatus(status);
    const resource = await this.findById(userId, id);
    if (!((resource.status === "reading" && nextStatus === "finished") ||
      (resource.status === "finished" && nextStatus === "reading"))) {
      throw new AppError(HttpStatus.BAD_REQUEST, "Resource status can only change between reading and finished");
    }
    const updated = await readerResourceModel.setStatus({ userId }, id, nextStatus);
    if (!updated) throw new AppError(HttpStatus.NOT_FOUND, "Reader resource not found");
    return updated;
  }

  private validateStatus(status: string): ReaderResource["status"] {
    if (status !== "not_started" && status !== "reading" && status !== "finished") {
      throw new AppError(HttpStatus.BAD_REQUEST, "Invalid resource status");
    }
    return status;
  }
}

export const readerResourceService = new ReaderResourceService();
