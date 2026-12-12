import { ApiError, apiRequest } from "@/api/apiClient";
import type { LibraryItem } from "@/types/library";
import { notifyReadingHistoryChanged } from "@/utils/readingHistoryEvents";

export function listLibraryItems(signal: AbortSignal): Promise<LibraryItem[]> {
  return apiRequest<LibraryItem[]>("library", { signal });
}

export async function setLibraryItemStatus(id: string, status: LibraryItem["state"]) {
  const result = await apiRequest<{ status: LibraryItem["state"] }>(`reader/resources/${encodeURIComponent(id)}/status`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status }),
  });
  return result.status;
}

export async function deleteLibraryItem(id: string) {
  try {
    await apiRequest<void>(`reader/resources/${encodeURIComponent(id)}`, { method: "DELETE" });
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 404) throw error;
  }
  notifyReadingHistoryChanged();
}
