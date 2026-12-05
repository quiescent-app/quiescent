export const libraryStatusLabels = {
  reading: "Reading",
  not_started: "Read Later",
  finished: "Finished",
} as const;

export interface LibraryItem {
  id: string;
  title: string;
  domain: string;
  type: "article" | "pdf";
  createdAt: string;
  lastOpenedAt: string | null;
  readingProgress: number;
  state: keyof typeof libraryStatusLabels;
}
