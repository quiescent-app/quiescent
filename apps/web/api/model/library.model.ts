import { and, asc, desc, eq, sql } from "drizzle-orm";

import { database } from "../db/client.js";
import { readerResources } from "../schema/readerResource.schema.js";
import { readerSessions } from "../schema/readerSession.schema.js";
import type { LibraryFilters } from "../utils/libraryFilters.js";
import type { ReaderOwner } from "./readerResource.model.js";

export async function listLibraryItems({ userId }: ReaderOwner, { sort, type, source }: LibraryFilters) {
  const latest = database.select({ progress: readerSessions.progress }).from(readerSessions)
    .where(and(eq(readerSessions.userId, userId), eq(readerSessions.resourceId, readerResources.id)))
    .orderBy(desc(readerSessions.createdAt), desc(readerSessions.id)).limit(1).as("latest_session");
  const lastOpened = readerResources.lastAccessedAt;
  const progress = sql<number>`coalesce(${latest.progress}, 0)`;
  // Count text in saved HTML without sending article bodies to the library.
  const wordCount = sql<number | null>`case
    when ${readerResources.status} = 'not_started' and ${readerResources.sourceType} = 'url'
    then regexp_count(
      regexp_replace(${readerResources.content}, '<[^>]*>|&nbsp;|&#160;|&#x0*a0;|\u00a0', ' ', 'gi'),
      '[^[:space:]]+'
    )
  end`;

  const domain = sql<string>`coalesce(${readerResources.sourceDomain}, 'Uploaded PDF')`;
  const order = sort === "oldest" ? asc : desc;
  const recentFirst = sort === null ? [sql`${lastOpened} desc nulls last`] : [];

  return database.select({
    id: readerResources.id,
    title: readerResources.title,
    domain: domain.as("domain"),
    type: sql<"article" | "pdf">`case when ${readerResources.sourceType} = 'pdf' then 'pdf' else 'article' end`.as("type"),
    createdAt: readerResources.createdAt,
    lastOpenedAt: lastOpened,
    readingProgress: progress.as("readingProgress"),
    wordCount: wordCount.as("wordCount"),
    state: readerResources.status,
  }).from(readerResources)
    .leftJoinLateral(latest, sql`true`)
    .where(and(
      eq(readerResources.userId, userId),
      type === null ? undefined : eq(readerResources.sourceType, type === "article" ? "url" : "pdf"),
      source === null ? undefined : eq(domain, source),
    ))
    .orderBy(...recentFirst, order(readerResources.createdAt), order(readerResources.id));
}
