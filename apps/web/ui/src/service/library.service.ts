import { apiRequest } from "@/api/apiClient";
import type { LibraryItem } from "@/types/library";

export function listLibraryItems(signal: AbortSignal): Promise<LibraryItem[]> {
  return apiRequest<LibraryItem[]>("library", { signal });
}
