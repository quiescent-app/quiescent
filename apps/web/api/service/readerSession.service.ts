import { AppError, HttpStatus } from "../errors/appError.js";
import { readerResourceModel } from "../model/readerResource.model.js";
import { readerSessionModel, type ReaderProgressInput } from "../model/readerSession.model.js";
import type { ReaderSession } from "../schema/readerSession.schema.js";

const MAX_POSITION = 2_147_483_647;

export class OpenReaderSessionError extends AppError {
  constructor(public readonly openSessionId: string) {
    super(HttpStatus.CONFLICT, "A previous reading session is still open. Resume here from the last saved position.");
  }
}

export class ReaderSessionService {
  async open(userId: string, resourceId: string, replaceSessionId?: string) {
    const resource = await this.findResource(userId, resourceId);
    if (resource.sourceType === "pdf") {
      throw new AppError(HttpStatus.CONFLICT, "PDF upload is not ready");
    }
    if (!resource.url) {
      throw new AppError(HttpStatus.BAD_REQUEST, "Only resources with a usable URL can be opened");
    }
    const statusChange = resource.status === "not_started" ? { from: "not_started", to: "reading" } as const : null;
    const owner = { userId };
    const session = await readerSessionModel.open(owner, resourceId, statusChange, replaceSessionId);
    if (session) return session;

    const openSessionId = await readerSessionModel.findOpenUrlSessionId(owner, resourceId);
    if (openSessionId) throw new OpenReaderSessionError(openSessionId);
    throw new AppError(HttpStatus.CONFLICT, "Reader resource could not be opened");
  }

  async findById(userId: string, id: string) {
    const session = await readerSessionModel.findById({ userId }, id);
    if (!session) throw new AppError(HttpStatus.NOT_FOUND, "Reader session not found");
    return session;
  }

  async findLatestSession(userId: string, resourceId: string) {
    await this.findResource(userId, resourceId);
    return readerSessionModel.findLatestSession({ userId }, resourceId);
  }

  async recent(userId: string) {
    return readerSessionModel.recent({ userId });
  }

  async updateProgress(userId: string, id: string, input: ReaderProgressInput, expectedRevision?: number, end = false) {
    const session = await this.findById(userId, id);
    const revision = expectedRevision ?? session.progressRevision;
    const matchesSavedCheckpoint = (current: ReaderSession) =>
      (current.endedAt !== null) === end && current.status === session.status &&
      current.progressRevision >= revision && current.progressRevision <= revision + (end ? 2 : 1) &&
      current.progress === input.progress && current.scrollOffset === input.scrollOffset && current.pageNumber === input.pageNumber;
    if (session.endedAt !== null) {
      if (matchesSavedCheckpoint(session)) return session;
      throw new AppError(HttpStatus.BAD_REQUEST, "Ended sessions cannot be changed");
    }
    if (expectedRevision !== undefined && session.status === "failed") {
      throw new AppError(HttpStatus.CONFLICT, "Resume the Reader session before saving progress");
    }
    if (!Number.isInteger(input.progress) || input.progress < 0 || input.progress > 100) {
      throw new AppError(HttpStatus.BAD_REQUEST, "Progress must be an integer between 0 and 100");
    }
    if (input.scrollOffset !== null && (!Number.isInteger(input.scrollOffset) || input.scrollOffset < 0 || input.scrollOffset > MAX_POSITION)) {
      throw new AppError(HttpStatus.BAD_REQUEST, `Scroll offset must be null or an integer between 0 and ${MAX_POSITION}`);
    }
    if (input.pageNumber !== null && (!Number.isInteger(input.pageNumber) || input.pageNumber < 1 || input.pageNumber > MAX_POSITION)) {
      throw new AppError(HttpStatus.BAD_REQUEST, `Page number must be null or an integer between 1 and ${MAX_POSITION}`);
    }
    const resource = await this.findResource(userId, session.resourceId);
    if (expectedRevision !== undefined && resource.sourceType === "pdf" && !resource.pdfObjectReference) {
      throw new AppError(HttpStatus.CONFLICT, "PDF upload is not ready");
    }
    if ((resource.sourceType === "url" && input.pageNumber !== null) ||
      (resource.sourceType === "pdf" && input.pageNumber === null && input.scrollOffset !== null)) {
      throw new AppError(HttpStatus.BAD_REQUEST, "Reading position does not match the resource source type");
    }
    if (session.status === "completed" && input.progress !== 100) {
      throw new AppError(HttpStatus.BAD_REQUEST, "Completed sessions must keep progress at 100");
    }
    const updated = await readerSessionModel.updateProgress({ userId }, id, input, revision, session.status, end);
    if (updated) return updated;

    // A retried final write may follow both an autosave and the original final write.
    const current = await this.findById(userId, id);
    if (matchesSavedCheckpoint(current)) return current;
    throw new AppError(HttpStatus.CONFLICT, "Reading progress has changed. Reload the saved position before continuing.");
  }

  async setStatus(userId: string, id: string, status: string, failureCode: string | null = null) {
    const session = await this.findById(userId, id);
    if (session.endedAt !== null) {
      throw new AppError(HttpStatus.BAD_REQUEST, "Ended sessions cannot be changed");
    }
    if (status !== "active" && status !== "completed" && status !== "failed") {
      throw new AppError(HttpStatus.BAD_REQUEST, "Invalid session status");
    }
    if (!((session.status === "active" && (status === "completed" || status === "failed")) ||
      ((session.status === "completed" || session.status === "failed") && status === "active"))) {
      throw new AppError(HttpStatus.BAD_REQUEST, "Invalid session status transition");
    }
    if (status === "completed" && session.progress !== 100) {
      throw new AppError(HttpStatus.BAD_REQUEST, "Progress must be 100 before completing a session");
    }
    if (status === "failed") {
      if (failureCode !== "unavailable" && failureCode !== "expired" && failureCode !== "unsupported") {
        throw new AppError(HttpStatus.BAD_REQUEST, "A valid failure code is required for failed sessions");
      }
    } else if (failureCode !== null) {
      throw new AppError(HttpStatus.BAD_REQUEST, "Failure code must be null for non-failed sessions");
    }
    const updated = await readerSessionModel.setStatus({ userId }, id, status, failureCode);
    if (!updated) throw new AppError(HttpStatus.CONFLICT, "Reader session could not be updated");
    return updated;
  }

  async end(userId: string, id: string) {
    const session = await readerSessionModel.end({ userId }, id);
    if (!session) throw new AppError(HttpStatus.NOT_FOUND, "Reader session not found");
    return session;
  }

  private async findResource(userId: string, resourceId: string) {
    const resource = await readerResourceModel.findById({ userId }, resourceId);
    if (!resource) throw new AppError(HttpStatus.NOT_FOUND, "Reader resource not found");
    return resource;
  }
}

export const readerSessionService = new ReaderSessionService();
