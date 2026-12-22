import { apiRequest } from "@/api/apiClient";
import { notifyReadingHistoryChanged } from "@/utils/readingHistoryEvents";
import type { ReaderAnnotation, ReaderAnnotationInput, ReadingCheckpoint, ReadingPosition, SavedResource } from "@/types/reader";

export function getSavedResource(resourceId: string, signal: AbortSignal): Promise<SavedResource> {
  return apiRequest<SavedResource>(`reader/resources/${encodeURIComponent(resourceId)}`, { signal });
}

export async function resumeReadingSession(resourceId: string): Promise<ReadingCheckpoint> {
  const checkpoint = await apiRequest<ReadingCheckpoint>(`reader/resources/${encodeURIComponent(resourceId)}/resume`, {
    method: "POST",
  });
  notifyReadingHistoryChanged();
  return checkpoint;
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

export function getReaderAnnotations(resourceId: string, signal: AbortSignal): Promise<ReaderAnnotation[]> {
  return apiRequest<ReaderAnnotation[]>(`reader/resources/${encodeURIComponent(resourceId)}/annotations`, { signal });
}

export function createReaderAnnotation(resourceId: string, input: ReaderAnnotationInput): Promise<ReaderAnnotation> {
  return apiRequest<ReaderAnnotation>(`reader/resources/${encodeURIComponent(resourceId)}/annotations`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export function deleteReaderAnnotation(resourceId: string, annotationId: string): Promise<void> {
  return apiRequest<void>(
    `reader/resources/${encodeURIComponent(resourceId)}/annotations/${encodeURIComponent(annotationId)}`,
    { method: "DELETE" },
  );
}

export function updateReaderAnnotationNote(resourceId: string, annotationId: string, note: string): Promise<ReaderAnnotation> {
  return apiRequest<ReaderAnnotation>(
    `reader/resources/${encodeURIComponent(resourceId)}/annotations/${encodeURIComponent(annotationId)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ note }),
    },
  );
}
