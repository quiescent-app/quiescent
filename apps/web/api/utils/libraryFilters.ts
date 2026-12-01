import { AppError, HttpStatus } from "../errors/appError.js";

export type LibraryFilters = {
  sort: "newest" | "oldest" | null;
  type: "article" | "pdf" | null;
  source: string | null;
};

export function parseLibraryFilters(query: Record<string, unknown>): LibraryFilters {
  const { sort = null, type = null, source = null } = query;
  if ((sort !== null && sort !== "newest" && sort !== "oldest") ||
    (type !== null && type !== "article" && type !== "pdf") ||
    (source !== null && (typeof source !== "string" || source.length < 1 || source.length > 1024 || source.includes("\0")))) {
    throw new AppError(HttpStatus.BAD_REQUEST, "Invalid Library sort or filters");
  }
  return { sort, type, source };
}
