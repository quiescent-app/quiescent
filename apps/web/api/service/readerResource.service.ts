import { AppError, HttpStatus } from "../errors/appError.js";
import { readerResourceModel } from "../model/readerResource.model.js";
import type { ReaderResource } from "../schema/readerResource.schema.js";
import { sanitizeReaderHtml } from "../utils/reader.utils.js";

export interface CreateReaderResourceRequest {
  url: string;
  title: string;
  content: string;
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

export class ReaderResourceService {
  async create(userId: string, input: CreateReaderResourceRequest) {
    const url = normalizeReaderUrl(input.url);
    const content = sanitizeReaderHtml(input.content);
    const result = await readerResourceModel.create({ userId }, {
      url: url.toString(), sourceDomain: url.hostname, title: input.title.trim(), content,
    });
    if (!result) throw new AppError(HttpStatus.CONFLICT, "Reader resource could not be resolved");
    return result;
  }

  async findByUrl(userId: string, url: string) {
    const normalized = normalizeReaderUrl(url).toString();
    const existing = await readerResourceModel.findByUrl({ userId }, normalized);
    if (!existing) throw new AppError(HttpStatus.NOT_FOUND, "Saved article not found");
    return existing;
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
    const updated = await readerResourceModel.setStatus({ userId }, id, nextStatus, [resource.status]);
    if (!updated) throw new AppError(HttpStatus.NOT_FOUND, "Reader resource not found");
    return updated;
  }

  async setLibraryStatus(userId: string, id: string, status: unknown) {
    const nextStatus = this.validateStatus(status);
    const updated = await readerResourceModel.setStatus({ userId }, id, nextStatus, ["not_started", "reading", "finished"]);
    if (!updated) throw new AppError(HttpStatus.NOT_FOUND, "Reader resource not found");
    return updated.status;
  }

  private validateStatus(status: unknown): ReaderResource["status"] {
    if (status !== "not_started" && status !== "reading" && status !== "finished") {
      throw new AppError(HttpStatus.BAD_REQUEST, "Invalid resource status");
    }
    return status;
  }
}

export const readerResourceService = new ReaderResourceService();
