export const libraryStatusLabels = {
  reading: "Reading",
  not_started: "Read Later",
  finished: "Finished",
} as const;

export interface LibraryItem {
  id: string;
  title: string;
  domain: string;
  url?: string | null;
  type: "article" | "pdf";
  createdAt: string;
  lastOpenedAt: string | null;
  readingProgress: number;
  estimatedReadingMinutes?: number | null;
  estimatedRemainingMinutes?: number | null;
  state: keyof typeof libraryStatusLabels;
}

export const folderColors = ["harbor", "heather", "teal", "celadon"] as const;
export type FolderColor = typeof folderColors[number];

export interface ReadingFolder {
  id: string;
  name: string;
  color: FolderColor;
  readingIds: string[];
  createdAt: string;
  updatedAt: string;
}
