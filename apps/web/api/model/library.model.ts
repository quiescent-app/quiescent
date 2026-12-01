import { and, desc, eq, sql } from "drizzle-orm";

import { database } from "../db/client.js";
import { readerResources } from "../schema/readerResource.schema.js";
import { readerSessions } from "../schema/readerSession.schema.js";
import type { ReaderOwner } from "./readerResource.model.js";

export async function listLibraryItems({ userId }: ReaderOwner) {
  const latest = database.select({ progress: readerSessions.progress }).from(readerSessions)
    .where(and(eq(readerSessions.userId, userId), eq(readerSessions.resourceId, readerResources.id)))
    .orderBy(desc(readerSessions.createdAt), desc(readerSessions.id)).limit(1).as("latest_session");
  const progress = sql<number>`coalesce(${latest.progress}, 0)`;

  return database.select({
    id: readerResources.id,
    title: readerResources.title,
    domain: sql<string>`coalesce(${readerResources.sourceDomain}, 'Uploaded PDF')`,
    type: sql<"article" | "pdf">`case when ${readerResources.sourceType} = 'pdf' then 'pdf' else 'article' end`,
    createdAt: readerResources.createdAt,
    lastOpenedAt: readerResources.lastAccessedAt,
    readingProgress: progress,
    state: sql<"not_started" | "reading" | "finished">`case
      when ${readerResources.status} = 'finished' or ${progress} = 100 then 'finished'
      when ${readerResources.lastAccessedAt} is not null or ${progress} > 0 then 'reading'
      else 'not_started' end`,
  }).from(readerResources)
    .leftJoinLateral(latest, sql`true`)
    .where(eq(readerResources.userId, userId))
    .orderBy(sql`${readerResources.lastAccessedAt} desc nulls last`, desc(readerResources.createdAt), desc(readerResources.id));
}
