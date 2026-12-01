import { and, desc, eq, sql } from "drizzle-orm";

import { database } from "../db/client.js";
import { articles } from "../schema/article.schema.js";
import { readerResources, type ReaderResource } from "../schema/readerResource.schema.js";
import { readerSessions } from "../schema/readerSession.schema.js";
import type { ReaderOwner } from "./readerResource.model.js";

export async function listLibraryItems({ userId }: ReaderOwner) {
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

  return database.select({
    id: sql<string>`coalesce(${resources.id}, ${savedArticles.id})`,
    title: sql<string>`coalesce(${savedArticles.title}, ${resources.title})`,
    domain: sql<string>`coalesce(${resources.domain}, ${savedArticles.domain}, 'Uploaded PDF')`,
    type: sql<"article" | "pdf">`case when ${resources.sourceType} = 'pdf' then 'pdf' else 'article' end`,
    createdAt: savedAt.mapWith(articles.createdAt),
    lastOpenedAt: lastOpened.mapWith(articles.lastAccessedAt),
    readingProgress: progress,
    state: sql<ReaderResource["status"]>`case
      when ${resources.status} = 'finished' or ${progress} = 100 then 'finished'
      when ${resources.status} = 'reading' or ${lastOpened} is not null or ${progress} > 0 then 'reading'
      else 'not_started' end`,
  }).from(resources)
    .fullJoin(savedArticles, eq(resources.url, savedArticles.url))
    .leftJoinLateral(latest, sql`true`)
    .orderBy(sql`${lastOpened} desc nulls last`, desc(savedAt), desc(resources.id), desc(savedArticles.id));
}
