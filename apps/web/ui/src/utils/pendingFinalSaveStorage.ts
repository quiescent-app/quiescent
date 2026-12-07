import type { PendingFinalSave } from "@/types/reader";

const MAX_CHECKPOINT_INTEGER = 2_147_483_647;

function storageKey(userId: string, articleId: string) {
  return `reader:pending-final-save:v1:${encodeURIComponent(userId)}:${encodeURIComponent(articleId)}`;
}

function isIntegerInRange(value: unknown, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= max;
}

export function readPendingFinalSave(userId: string, articleId: string): PendingFinalSave | null {
  try {
    const entry = window.localStorage.getItem(storageKey(userId, articleId));
    if (entry === null) return null;
    const value: unknown = JSON.parse(entry);
    if (!value || typeof value !== "object") return null;

    const { sessionId, revision, progress, scrollOffset } = value as Record<string, unknown>;
    if (typeof sessionId !== "string" || !sessionId.trim() ||
        !isIntegerInRange(revision, MAX_CHECKPOINT_INTEGER) || !isIntegerInRange(progress, 100) ||
        (scrollOffset !== null && !isIntegerInRange(scrollOffset, MAX_CHECKPOINT_INTEGER))) {
      return null;
    }
    return { sessionId, revision, progress, scrollOffset };
  } catch {
    return null;
  }
}

export function storePendingFinalSave(userId: string, articleId: string, save: PendingFinalSave) {
  try {
    window.localStorage.setItem(storageKey(userId, articleId), JSON.stringify(save));
  } catch {
    // The live request can still save the checkpoint when browser storage is unavailable.
  }
}

export function clearPendingFinalSave(userId: string, articleId: string, submitted: PendingFinalSave) {
  try {
    const stored = readPendingFinalSave(userId, articleId);
    if (stored?.sessionId === submitted.sessionId && stored.revision === submitted.revision &&
        stored.progress === submitted.progress && stored.scrollOffset === submitted.scrollOffset) {
      window.localStorage.removeItem(storageKey(userId, articleId));
    }
  } catch {
    // If the entry survives, the same final save can be replayed safely.
  }
}
