export interface LibraryItem {
  id: string;
  title: string;
  domain: string;
  type: "article" | "pdf";
  createdAt: string;
  lastOpenedAt: string | null;
  readingProgress: number;
  state: "not_started" | "reading" | "finished";
}
