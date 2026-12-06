import { ApiError } from "@/api/http";
import { endReadingSession, writeCheckpoint } from "@/service/reader.service";
import type { PendingFinalSave, ReadingCheckpoint, ReadingPosition } from "@/types/reader";
import { clearPendingFinalSave, readPendingFinalSave, storePendingFinalSave } from "@/utils/pendingFinalSaveStorage";

const inFlightFinalSaves = new Map<string, Promise<void>>();
const RECOVERY_RETRY_DELAY_MS = 350;

export function isEndedSessionError(error: unknown) {
  return error instanceof ApiError && error.status === 400 && error.message === "Ended sessions cannot be changed";
}

function submitFinalSave(userId: string, articleId: string, save: PendingFinalSave, persist: boolean) {
  const key = JSON.stringify([userId, articleId, save.sessionId]);
  const inFlight = inFlightFinalSaves.get(key);
  if (inFlight) return inFlight;

  if (persist) storePendingFinalSave(userId, articleId, save);
  const request = writeCheckpoint({ id: save.sessionId, progressRevision: save.revision }, save, true)
    .then(() => clearPendingFinalSave(userId, articleId, save))
    .finally(() => inFlightFinalSaves.delete(key));
  inFlightFinalSaves.set(key, request);
  return request;
}

export function saveFinalCheckpoint(
  userId: string,
  articleId: string,
  checkpoint: ReadingCheckpoint,
  { progress, scrollOffset }: ReadingPosition,
) {
  return submitFinalSave(userId, articleId, {
    sessionId: checkpoint.id,
    revision: checkpoint.progressRevision,
    progress,
    scrollOffset,
  }, true);
}

function isTemporaryFailure(error: unknown) {
  return error instanceof TypeError || (error instanceof ApiError &&
    (error.status === 408 || (error.status >= 500 && error.status < 600)));
}

async function retryTemporaryFailure<T>(operation: () => Promise<T>, signal: AbortSignal): Promise<T> {
  signal.throwIfAborted();
  try {
    return await operation();
  } catch (error) {
    if (signal.aborted || !isTemporaryFailure(error)) throw error;
    await new Promise<void>((resolve) => window.setTimeout(resolve, RECOVERY_RETRY_DELAY_MS));
    signal.throwIfAborted();
    return operation();
  }
}

export async function recoverPendingFinalSave(userId: string, articleId: string, signal: AbortSignal) {
  const pending = readPendingFinalSave(userId, articleId);
  if (!pending) return;

  try {
    await retryTemporaryFailure(() => submitFinalSave(userId, articleId, pending, false), signal);
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof ApiError && error.status === 409) {
      await retryTemporaryFailure(() => endReadingSession(pending.sessionId, signal), signal);
    } else if (!isEndedSessionError(error)) {
      throw error;
    }
    clearPendingFinalSave(userId, articleId, pending);
  }
}
