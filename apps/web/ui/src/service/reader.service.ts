import { apiRequest } from "@/api/apiClient";
import type { ReadingCheckpoint, ReadingPosition, SavedResource } from "@/types/reader";

export function getSavedResource(resourceId: string, signal: AbortSignal): Promise<SavedResource> {
  return apiRequest<SavedResource>(`reader/resources/${encodeURIComponent(resourceId)}`, { signal });
}

export function resumeReadingSession(resourceId: string): Promise<ReadingCheckpoint> {
  return apiRequest<ReadingCheckpoint>(`reader/resources/${encodeURIComponent(resourceId)}/resume`, {
    method: "POST",
  });
}

export function endReadingSession(sessionId: string, signal: AbortSignal): Promise<ReadingCheckpoint> {
  return apiRequest<ReadingCheckpoint>(`reader/sessions/${encodeURIComponent(sessionId)}/end`, { method: "POST", signal });
}

export function writeCheckpoint(
  checkpoint: Pick<ReadingCheckpoint, "id" | "progressRevision">,
  { progress, scrollOffset }: ReadingPosition,
  end = false,
): Promise<ReadingCheckpoint> {
  return apiRequest<ReadingCheckpoint>(`reader/sessions/${checkpoint.id}/progress`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      progress,
      scrollOffset,
      pageNumber: null,
      revision: checkpoint.progressRevision,
      ...(end && { end }),
    }),
    keepalive: true,
  });
}
