import { createContext, useContext } from "react";
import type { ReadingFolder } from "@/types/library";

export type FolderAction =
  | { kind: "assign"; readingId: string; title: string }
  | { kind: "create"; readingId?: string }
  | { kind: "rename" | "color" | "manage" | "delete"; folder: ReadingFolder };

export const FolderDialogContext = createContext<(action: FolderAction, trigger?: HTMLElement) => void>(() => {});
export function useFolderDialog() {
  return useContext(FolderDialogContext);
}
