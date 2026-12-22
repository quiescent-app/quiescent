import { createContext, useContext } from "react";
import type { LibraryItem, ReadingFolder } from "@/types/library";

export const overviewUrl = "/library?view=folders";
export const folderUrl = (id: string) => overviewUrl + "&folder=" + id;

export function readingLabel(count: number) {
  return count + (count === 1 ? " reading" : " readings");
}

export function indexLibrary(items: LibraryItem[], folders: ReadingFolder[]) {
  const byId = new Map(items.map(item => [item.id, item]));
  const folderIds = new Map<string, string[]>();
  const contents = new Map<string, LibraryItem[]>();
  for (const folder of folders) {
    const readings: LibraryItem[] = [];
    for (const id of folder.readingIds) {
      const item = byId.get(id);
      if (item) readings.push(item);
      folderIds.set(id, [...(folderIds.get(id) ?? []), folder.id]);
    }
    contents.set(folder.id, readings);
  }
  const unfiled = items.filter(item => !folderIds.has(item.id));
  contents.set("unfiled", unfiled);
  return { folderIds, contents, unfiled };
}

interface LibraryState extends ReturnType<typeof indexLibrary> {
  items: LibraryItem[];
  folders: ReadingFolder[];
  loading: boolean;
  foldersLoading: boolean;
  itemsError: boolean;
  foldersError: boolean;
  refresh: () => void;
  updateStatus: (id: string, state: LibraryItem["state"]) => void;
  removeItem: (id: string) => void;
  updateFolderReadings: (selection: Pick<ReadingFolder, "id" | "readingIds">) => void;
  saveFolder: (folder: ReadingFolder) => void;
  removeFolder: (deleted: { id: string }) => void;
  updateMemberships: (assignment: { resourceId: string; folderIds: string[] }) => void;
}

export const LibraryContext = createContext<LibraryState | null>(null);
export function useLibrary() {
  const library = useContext(LibraryContext);
  if (!library) throw new Error("LibraryProvider is required");
  return library;
}
