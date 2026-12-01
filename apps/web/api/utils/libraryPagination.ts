import { AppError, HttpStatus } from "../errors/appError.js";
import { readerResources } from "../schema/readerResource.schema.js";

export const libraryStatuses = readerResources.status.enumValues;
export type LibraryStatus = typeof libraryStatuses[number];

type Filters = { sort: "newest" | "oldest"; type: "article" | "pdf" | null; source: string | null };
type CursorPosition = { at: string; id: string };
export type LibraryPageQuery = Filters & (
  { status: null; after: null } | { status: LibraryStatus; after: CursorPosition }
);

const timestampPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;
const idPattern = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;

function cursorKey(filters: Filters, status: LibraryStatus) {
  return [status, filters.sort, filters.type, filters.source];
}

export function encodeLibraryCursor(filters: Filters, status: LibraryStatus, position: CursorPosition) {
  return Buffer.from(JSON.stringify({ key: cursorKey(filters, status), ...position })).toString("base64url");
}

function decodeLibraryCursor(cursor: string, filters: Filters, status: LibraryStatus): CursorPosition {
  try {
    const { key, at, id } = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as Record<string, unknown>;
    if (JSON.stringify(key) === JSON.stringify(cursorKey(filters, status)) &&
      typeof at === "string" && timestampPattern.test(at) && new Date(at).toISOString() === at.slice(0, 23) + "Z" &&
      typeof id === "string" && idPattern.test(id)) return { at, id };
  } catch {
    // Invalid encodings, JSON, and dates use the same error as a mismatched cursor.
  }
  throw new AppError(HttpStatus.BAD_REQUEST, "Invalid Library cursor");
}

export function parseLibraryPageQuery(query: Record<string, unknown>): LibraryPageQuery {
  const { sort = "newest", type = null, source = null, status = null, cursor = null } = query;
  if ((sort !== "newest" && sort !== "oldest") ||
    (type !== null && type !== "article" && type !== "pdf") ||
    (source !== null && (typeof source !== "string" || source.length < 1 || source.length > 1024 || source.includes("\0")))) {
    throw new AppError(HttpStatus.BAD_REQUEST, "Invalid Library sort or filters");
  }
  const filters = { sort, type, source } satisfies Filters;
  if (status === null && cursor === null) return { ...filters, status, after: null };
  const category = libraryStatuses.find((entry) => entry === status);
  if (!category || typeof cursor !== "string" || cursor.length > 8192 || !/^[\w-]+$/.test(cursor)) {
    throw new AppError(HttpStatus.BAD_REQUEST, "Library status and cursor are required together");
  }
  return { ...filters, status: category, after: decodeLibraryCursor(cursor, filters, category) };
}
