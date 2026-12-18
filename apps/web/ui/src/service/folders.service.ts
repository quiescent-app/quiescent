import { apiRequest } from "@/api/apiClient";
import type { ReadingFolder } from "@/types/library";

const path = "library/folders";
type Changes = Pick<ReadingFolder, "name" | "color">;

function write<T>(url: string, method: string, body?: object) {
  return apiRequest<T>(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export const folderService = {
  list: (signal: AbortSignal) => apiRequest<ReadingFolder[]>(path, { signal }),
  create: (name: string, readingIds: string[]) => write<ReadingFolder>(path, "POST", { name, readingIds }),
  update: (id: string, changes: Partial<Changes>) => write<ReadingFolder>(path + "/" + id, "PATCH", changes),
  manageReadings: (id: string, readingIds: string[]) =>
    write<Pick<ReadingFolder, "id" | "readingIds">>(path + "/" + id + "/readings", "PUT", { readingIds }),
  remove: (id: string) => write<{ id: string }>(path + "/" + id, "DELETE"),
  assign: (id: string, folderIds: string[]) =>
    write<{ resourceId: string; folderIds: string[] }>("library/readings/" + id + "/folders", "PUT", { folderIds }),
};
