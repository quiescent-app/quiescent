import { and, desc, eq, sql } from "drizzle-orm";

import { database } from "../db/client.js";
import { articles } from "../schema/article.schema.js";
import { readerResources, type ReaderResource } from "../schema/readerResource.schema.js";
import { readerSessions } from "../schema/readerSession.schema.js";
import type { LibraryPageQuery, LibraryStatus } from "../utils/libraryPagination.js";
import type { ReaderOwner } from "./readerResource.model.js";

function libraryItems({ userId }: ReaderOwner) {
  const savedArticles = database.select({
    id: articles.id, url: articles.url, title: articles.title, domain: articles.domain,
    createdAt: articles.createdAt, lastAccessedAt: articles.lastAccessedAt,
    progress: articles.readingProgress,
  }).from(articles).where(eq(articles.userId, userId)).as("saved_articles");
  const resources = database.select({
    id: readerResources.id, url: readerResources.url, title: readerResources.title,
    domain: readerResources.sourceDomain, sourceType: readerResources.sourceType,
    status: readerResources.status, createdAt: readerResources.createdAt,
    lastAccessedAt: readerResources.lastAccessedAt,
  }).from(readerResources).where(eq(readerResources.userId, userId)).as("saved_resources");
  const latest = database.select({ progress: readerSessions.progress }).from(readerSessions)
    .where(and(eq(readerSessions.userId, userId), eq(readerSessions.resourceId, resources.id)))
    .orderBy(desc(readerSessions.createdAt), desc(readerSessions.id)).limit(1).as("latest_session");
  const lastOpened = sql`coalesce(${resources.lastAccessedAt},
    nullif(${savedArticles.lastAccessedAt}, ${savedArticles.createdAt}))`;
  const savedAt = sql`coalesce(${savedArticles.createdAt}, ${resources.createdAt})`;
  const progress = sql<number>`coalesce(${latest.progress}, ${savedArticles.progress}, 0)`;

  const items = database.select({
    id: sql<string>`coalesce(${resources.id}, ${savedArticles.id})`.as("id"),
    title: sql<string>`coalesce(${savedArticles.title}, ${resources.title})`.as("title"),
    domain: sql<string>`coalesce(${resources.domain}, ${savedArticles.domain}, 'Uploaded PDF')`.as("domain"),
    type: sql<"article" | "pdf">`case when ${resources.sourceType} = 'pdf' then 'pdf' else 'article' end`.as("type"),
    createdAt: savedAt.mapWith(articles.createdAt).as("createdAt"),
    lastOpenedAt: lastOpened.mapWith(articles.lastAccessedAt).as("lastOpenedAt"),
    readingProgress: progress.as("readingProgress"),
    state: sql<ReaderResource["status"]>`case
      when ${resources.status} = 'finished' or ${progress} = 100 then 'finished'
      when ${resources.status} = 'reading' or ${lastOpened} is not null or ${progress} > 0 then 'reading'
      else 'not_started' end`.as("state"),
  }).from(resources)
    .fullJoin(savedArticles, eq(resources.url, savedArticles.url))
    .leftJoinLateral(latest, sql`true`);

  return { items, legacyOrder: [sql`${lastOpened} desc nulls last`, desc(savedAt), desc(resources.id), desc(savedArticles.id)] };
}

export async function listLibraryItems(owner: ReaderOwner) {
  const { items, legacyOrder } = libraryItems(owner);
  return items.orderBy(...legacyOrder);
}

type LibraryItem = Awaited<ReturnType<typeof listLibraryItems>>[number];
type PageRow = Omit<LibraryItem, "createdAt" | "lastOpenedAt"> & {
  createdAt: string;
  lastOpenedAt: string | null;
  cursorAt: string;
};

export const LIBRARY_PAGE_SIZE = 5;

export async function pageLibraryItems(owner: ReaderOwner, query: LibraryPageQuery) {
  const { items } = libraryItems(owner);
  const newest = query.sort === "newest";
  const order = newest ? sql`desc` : sql`asc`;
  const comparison = newest ? sql`<` : sql`>`;
  const after = query.after
    ? sql`WHERE state = ${query.status} AND ("createdAt", id) ${comparison} (${query.after.at}::timestamptz, ${query.after.id}::uuid)`
    : sql``;
  const sources = query.after ? sql`'[]'::jsonb`
    : sql`(SELECT coalesce(jsonb_agg(DISTINCT domain ORDER BY domain), '[]'::jsonb) FROM library)`;

  const { rows: [result] } = await database.execute<{
    items: PageRow[];
    totals: Partial<Record<LibraryStatus, number>>;
    sources: string[];
  }>(sql`
    WITH library AS (${items}),
    filtered AS (
      SELECT * FROM library
      WHERE (${query.type}::text IS NULL OR type = ${query.type})
        AND (${query.source}::text IS NULL OR domain = ${query.source})
    ),
    totals AS (SELECT state, count(*)::int AS total FROM filtered GROUP BY state),
    candidates AS (
      SELECT *, to_char("createdAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "cursorAt",
        row_number() OVER (PARTITION BY state ORDER BY "createdAt" ${order}, id ${order}) AS position
      FROM filtered ${after}
    )
    SELECT
      (SELECT coalesce(jsonb_agg(to_jsonb(candidates) - 'position' ORDER BY position), '[]'::jsonb)
        FROM candidates WHERE position <= ${LIBRARY_PAGE_SIZE + 1}) AS items,
      (SELECT coalesce(jsonb_object_agg(state, total), '{}'::jsonb) FROM totals) AS totals,
      ${sources} AS sources
  `);
  if (!result) throw new Error("Library page query returned no result");
  return result;
}
