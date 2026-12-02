import { and, asc, desc, eq, sql } from "drizzle-orm";

import { database } from "../db/client.js";
import { readerResources, type ReaderResource } from "../schema/readerResource.schema.js";
import { readerSessions } from "../schema/readerSession.schema.js";
import type { LibraryFilters } from "../utils/libraryFilters.js";
import type { ReaderOwner } from "./readerResource.model.js";

export async function listLibraryItems({ userId }: ReaderOwner, { sort, type, source }: LibraryFilters) {
  const latest = database.select({ progress: readerSessions.progress }).from(readerSessions)
    .where(and(eq(readerSessions.userId, userId), eq(readerSessions.resourceId, readerResources.id)))
    .orderBy(desc(readerSessions.createdAt), desc(readerSessions.id)).limit(1).as("latest_session");
  const lastOpened = readerResources.lastAccessedAt;
  const progress = sql<number>`coalesce(${latest.progress}, 0)`;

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
    state: sql<ReaderResource["status"]>`case
      when ${readerResources.statusManuallySet} then ${readerResources.status}
      when ${readerResources.status} = 'finished' or ${progress} = 100 then 'finished'
      when ${readerResources.status} = 'reading' or ${lastOpened} is not null or ${progress} > 0 then 'reading'
      else 'not_started' end`.as("state"),
  }).from(readerResources)
    .leftJoinLateral(latest, sql`true`)
    .where(and(
      eq(readerResources.userId, userId),
      type === null ? undefined : eq(readerResources.sourceType, type === "article" ? "url" : "pdf"),
      source === null ? undefined : eq(domain, source),
    ))
    .orderBy(...recentFirst, order(readerResources.createdAt), order(readerResources.id));
}
