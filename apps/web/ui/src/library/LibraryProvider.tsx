import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { readingHistoryChanged } from "@/utils/readingHistoryEvents";
import { folderService } from "@/service/folders.service";
import { listLibraryItems } from "@/service/library.service";
import { indexLibrary, LibraryContext } from "./useLibrary";

function useCollection<T>(load: (signal: AbortSignal) => Promise<T[]>) {
  const [data, setData] = useState<T[] | null>(null);
  const [error, setError] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const refresh = useCallback(() => {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    load(controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setData(result);
      setError(false);
    }).catch(() => {
      if (!controller.signal.aborted) setError(true);
    });
  }, [load]);

  useEffect(() => () => pending.current?.abort(), []);

  function update(change: T[] | ((rows: T[]) => T[])) {
    // An older fetch must never undo a confirmed mutation.
    pending.current?.abort();
    setData(rows => typeof change === "function" ? change(rows ?? []) : change);
    setError(false);
  }
  return { data, refresh, update, error };
}

export function LibraryProvider({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const readings = useCollection(listLibraryItems);
  const groups = useCollection(folderService.list);
  const { refresh: loadItems } = readings;
  const { refresh: loadFolders } = groups;
  const refresh = useCallback(() => {
    loadItems();
    loadFolders();
  }, [loadItems, loadFolders]);

  useEffect(() => {
    refresh();
    window.addEventListener(readingHistoryChanged, loadItems);
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    return () => {
      window.removeEventListener(readingHistoryChanged, loadItems);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
    };
  }, [pathname, refresh, loadItems]);

  const items = readings.data;
  const folders = groups.data;
  const index = useMemo(() => indexLibrary(items ?? [], folders ?? []), [items, folders]);

  return (
    <LibraryContext.Provider value={{
      ...index, refresh, items: items ?? [], folders: folders ?? [],
      loading: !items && !readings.error, foldersLoading: !folders && !groups.error,
      itemsError: readings.error, foldersError: groups.error,
      saveFolder(saved) {
        groups.update(rows => rows.some(folder => folder.id === saved.id)
          ? rows.map(folder => folder.id === saved.id ? saved : folder)
          : [...rows, saved]);
      },
      updateFolderReadings({ id, readingIds }) {
        groups.update(rows => rows.map(folder => folder.id === id ? { ...folder, readingIds } : folder));
      },
      removeFolder({ id }) {
        groups.update(rows => rows.filter(folder => folder.id !== id));
      },
      updateMemberships({ resourceId, folderIds }) {
        groups.update(rows => rows.map(folder => {
          const selected = folderIds.includes(folder.id);
          if (selected === folder.readingIds.includes(resourceId)) return folder;
          const readingIds = selected
            ? [...folder.readingIds, resourceId]
            : folder.readingIds.filter(id => id !== resourceId);
          return { ...folder, readingIds };
        }));
      },
      updateStatus(id, state) {
        readings.update(rows => rows.map(item => item.id === id ? { ...item, state } : item));
      },
      removeItem(id) {
        readings.update(rows => rows.filter(item => item.id !== id));
        if (folders) groups.update(rows => rows.map(folder => ({
          ...folder, readingIds: folder.readingIds.filter(key => key !== id),
        })));
      },
    }}>
      {children}
    </LibraryContext.Provider>
  );
}
