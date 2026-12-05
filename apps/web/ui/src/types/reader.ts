import type { LibraryItem } from "@/types/library";

export interface ReadingCheckpoint {
  id: string;
  progress: number;
  progressRevision: number;
  scrollOffset: number | null;
}

export type ReadingPosition = Pick<ReadingCheckpoint, "progress" | "scrollOffset">;

export interface PendingFinalSave extends ReadingPosition {
  sessionId: string;
  revision: number;
}

export type FinishReadingVisit = (capturePosition: boolean) => Promise<boolean>;

export interface SavedResource {
  id: string;
  title: string;
  sourceDomain: string | null;
  sourceType: "url" | "pdf";
  content: string | null;
  status: LibraryItem["state"];
}

export interface SavedReadingSession extends ReadingCheckpoint {
  resource: SavedResource & { content: string };
}
