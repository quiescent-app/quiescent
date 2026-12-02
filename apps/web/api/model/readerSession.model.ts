import { randomUUID } from "node:crypto";
import { and, desc, eq, exists, isNull, lt, sql } from "drizzle-orm";
import { database } from "../db/client.js";
import { readerResources, type ReaderResource } from "../schema/readerResource.schema.js";
import { readerSessions, type ReaderSession } from "../schema/readerSession.schema.js";
import type { ReaderOwner } from "./readerResource.model.js";

export type ReaderProgressInput = Pick<ReaderSession, "progress" | "scrollOffset" | "pageNumber">;
export type OpeningResourceStatusChange = {
  from: ReaderResource["status"];
  to: ReaderResource["status"];
};

function usableSource() {
  return sql`((${readerResources.sourceType} = 'url' AND ${readerResources.url} IS NOT NULL)
    OR (${readerResources.sourceType} = 'pdf' AND ${readerResources.pdfObjectReference} IS NOT NULL))`;
}

/** Stores each visit to a resource and keeps previous reading sessions. */
export class ReaderSessionModel {
  /** Finds this user's newest session for a resource, even if it has ended. Returns null if none exists. */
  async findLatestSession(owner: ReaderOwner, resourceId: string): Promise<ReaderSession | null> {
    const [session] = await database.select().from(readerSessions)
      .where(and(eq(readerSessions.userId, owner.userId), eq(readerSessions.resourceId, resourceId)))
      .orderBy(sql`${readerSessions.createdAt} DESC NULLS LAST`, sql`${readerSessions.id} DESC NULLS LAST`).limit(1);
    return session ?? null;
  }

  /**
   * Starts a new session using the previous session's progress and reading position.
   * When reusing an active session, updates only when the resource was last opened.
   * Otherwise ends the previous open session and records a new visit.
   * The supplied status change applies only when the resource's old status matches.
   * All changes succeed together or are undone together. Returns null if the resource cannot be opened.
   */
  async open(
    owner: ReaderOwner, resourceId: string, resourceStatusChange: OpeningResourceStatusChange | null,
    reuseActive = false,
  ): Promise<ReaderSession | null> {
    const owned = and(eq(readerResources.id, resourceId), eq(readerResources.userId, owner.userId));
    const resourceSessions = and(eq(readerSessions.resourceId, resourceId), eq(readerSessions.userId, owner.userId));
    const active = and(resourceSessions, isNull(readerSessions.endedAt), eq(readerSessions.status, "active"));
    const activeSession = database.select({ id: readerSessions.id }).from(readerSessions).where(active);
    const id = randomUUID();
    const usable = and(owned, usableSource(), sql`NOT EXISTS (
      SELECT 1 FROM reader_sessions AS previous
      WHERE previous.id = (SELECT id FROM reader_sessions
        WHERE resource_id = ${resourceId} AND user_id = ${owner.userId}
        ORDER BY created_at DESC NULLS LAST, id DESC NULLS LAST LIMIT 1)
      AND ((${readerResources.sourceType} = 'url' AND previous.page_number IS NOT NULL)
        OR (${readerResources.sourceType} = 'pdf' AND previous.scroll_offset IS NOT NULL AND previous.page_number IS NULL))
    )`);
    const readable = and(usable, reuseActive ? sql`NOT ${exists(activeSession)}` : undefined);
    const selected = reuseActive
      ? and(active, exists(database.select({ id: readerResources.id }).from(readerResources).where(usable)))
      : and(resourceSessions, eq(readerSessions.id, id));
    const openedAt = reuseActive ? sql`clock_timestamp()` : sql`(SELECT created_at FROM reader_sessions WHERE id = ${id} AND user_id = ${owner.userId})`;
    const initialProgress = sql`COALESCE(previous.progress, 0)`;
    const [, , , , inserted] = await database.batch([
      database.select({ id: readerResources.id }).from(readerResources).where(owned).for("update"),
      database.update(readerSessions).set({ endedAt: sql`clock_timestamp()`, updatedAt: sql`clock_timestamp()` })
        .where(and(resourceSessions, isNull(readerSessions.endedAt),
          exists(database.select({ id: readerResources.id }).from(readerResources).where(readable)))),
      database.execute(sql`WITH visit AS MATERIALIZED (SELECT clock_timestamp() AS opened_at)
        INSERT INTO ${readerSessions}
          (id, user_id, resource_id, initial_progress, progress,
           scroll_offset, page_number, status, failure_code, created_at, updated_at)
        SELECT ${id}::uuid, ${readerResources.userId}, ${readerResources.id},
          ${initialProgress}, ${initialProgress},
          previous.scroll_offset, previous.page_number,
          ${reuseActive ? sql`'active'` : sql`COALESCE(previous.status, 'active')`},
          ${reuseActive ? sql`NULL` : sql`previous.failure_code`},
          visit.opened_at, visit.opened_at
        FROM ${readerResources} CROSS JOIN visit
        LEFT JOIN LATERAL (SELECT * FROM reader_sessions
          WHERE resource_id = ${readerResources.id} AND user_id = ${owner.userId}
          ORDER BY created_at DESC NULLS LAST, id DESC NULLS LAST LIMIT 1) AS previous ON true
        WHERE ${readable}`),
      database.update(readerResources).set({
        ...(resourceStatusChange ? {
          status: sql`CASE WHEN ${readerResources.status} = ${resourceStatusChange.from}
            THEN ${resourceStatusChange.to} ELSE ${readerResources.status} END`,
        } : {}),
        lastAccessedAt: openedAt, updatedAt: openedAt,
      })
        .where(and(owned, exists(database.select({ id: readerSessions.id }).from(readerSessions)
          .where(selected)))),
      database.select().from(readerSessions).where(selected),
    ]);
    return inserted[0] ?? null;
  }

  /** Finds this user's session, including one that has ended. Returns null if not found. */
  async findById(owner: ReaderOwner, id: string) {
    const [session] = await database.select().from(readerSessions).where(and(eq(readerSessions.id, id), eq(readerSessions.userId, owner.userId))).limit(1);
    return session ?? null;
  }

  /** Lists all of this user's sessions, newest first. */
  async recent(owner: ReaderOwner): Promise<ReaderSession[]> {
    return database.select().from(readerSessions)
      .where(eq(readerSessions.userId, owner.userId))
      .orderBy(desc(readerSessions.createdAt));
  }

  /**
   * Saves a changed position only while the caller's revision is current.
   * Returns null when the position is unchanged or the session has changed.
   */
  async updateProgress(
    owner: ReaderOwner, id: string, input: ReaderProgressInput,
    expectedRevision: number, expectedStatus?: ReaderSession["status"],
  ): Promise<ReaderSession | null> {
    const samePosition = sql`(${readerSessions.progress}, ${readerSessions.scrollOffset}, ${readerSessions.pageNumber})
      IS NOT DISTINCT FROM (${input.progress}::integer, ${input.scrollOffset}::integer, ${input.pageNumber}::integer)`;
    const ownedSession = and(eq(readerSessions.id, id), eq(readerSessions.userId, owner.userId));
    const writeCheckpoint = database.update(readerSessions).set({
      progress: input.progress,
      scrollOffset: input.scrollOffset, pageNumber: input.pageNumber,
      progressRevision: sql`${readerSessions.progressRevision} + 1`,
      updatedAt: sql`clock_timestamp()`,
    }).where(and(
      ownedSession, isNull(readerSessions.endedAt),
      eq(readerSessions.progressRevision, expectedRevision), sql`NOT ${samePosition}`,
      expectedStatus === undefined ? undefined : eq(readerSessions.status, expectedStatus),
      sql`(${readerSessions.status} <> 'completed' OR ${input.progress} = 100)`,
    )).returning();
    if (input.progress !== 100) return (await writeCheckpoint)[0] ?? null;

    const saved = database.$with("saved_checkpoint").as(writeCheckpoint);
    // Data-modifying CTEs share a snapshot, so this sees progress before the write.
    const previouslyIncomplete = database.select({ id: readerSessions.id }).from(readerSessions)
      .where(and(ownedSession, lt(readerSessions.progress, 100)));
    const finished = database.$with("finished_resource").as(database.update(readerResources)
      .set({ status: "finished", updatedAt: sql`clock_timestamp()` })
      .where(and(
        eq(readerResources.userId, owner.userId),
        eq(readerResources.status, "reading"),
        exists(database.select({ id: saved.id }).from(saved).where(eq(saved.resourceId, readerResources.id))),
        exists(previouslyIncomplete),
      )).returning({ id: readerResources.id }));
    // Lock the resource first, matching the lock order used when opening a session.
    const sessionForResource = database.select({ id: readerSessions.id }).from(readerSessions)
      .where(and(ownedSession, eq(readerSessions.resourceId, readerResources.id)));
    const resource = database.select({ id: readerResources.id }).from(readerResources)
      .where(and(eq(readerResources.userId, owner.userId), exists(sessionForResource))).for("update");
    const [, updated] = await database.batch([resource, database.with(saved, finished).select().from(saved)]);
    return updated[0] ?? null;
  }

  /**
   * Saves status, failure code, and modification time for this user's open session.
   * Returns the updated session, or null if it is missing, belongs to another user, or has ended.
   */
  async setStatus(
    owner: ReaderOwner, id: string, status: ReaderSession["status"],
    failureCode: ReaderSession["failureCode"] = null,
  ): Promise<ReaderSession | null> {
    const [session] = await database.update(readerSessions).set({
      status, failureCode, updatedAt: sql`clock_timestamp()`,
    }).where(and(
      eq(readerSessions.id, id), eq(readerSessions.userId, owner.userId), isNull(readerSessions.endedAt),
    )).returning();
    return session ?? null;
  }

  /**
   * Marks this user's session as ended without changing reading progress.
   * If it has already ended, returns it unchanged. Returns null if it does not exist.
   */
  async end(owner: ReaderOwner, id: string): Promise<ReaderSession | null> {
    const [session] = await database.update(readerSessions)
      .set({ endedAt: sql`clock_timestamp()`, updatedAt: sql`clock_timestamp()` })
      .where(and(eq(readerSessions.id, id), eq(readerSessions.userId, owner.userId), isNull(readerSessions.endedAt)))
      .returning();
    return session ?? this.findById(owner, id);
  }
}

export const readerSessionModel = new ReaderSessionModel();
