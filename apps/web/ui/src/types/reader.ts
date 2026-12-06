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
  status: "not_started" | "reading" | "finished";
  content: string | null;
}

export interface SavedReadingSession extends ReadingCheckpoint {
  resource: SavedResource & { content: string };
}

export interface ReaderAnnotation {
  id: string;
  resourceId: string;
  kind: "highlight" | "note";
  quote: string;
  note: string | null;
  startOffset: number;
  endOffset: number;
  createdAt: string;
}

export type ReaderAnnotationInput = Pick<ReaderAnnotation,
  "kind" | "quote" | "note" | "startOffset" | "endOffset">;
