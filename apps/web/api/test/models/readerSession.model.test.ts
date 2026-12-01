import type { PGlite } from "@electric-sql/pglite";
import type { NeonQueryFunction } from "@neondatabase/serverless";
import { and, eq, isNull, sql } from "drizzle-orm";
import { drizzle as neonDrizzle } from "drizzle-orm/neon-http";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../app.js";
import { articles } from "../../schema/article.schema.js";
import { ReaderResourceModel, type ReaderOwner } from "../../model/readerResource.model.js";
import { ReaderSessionModel } from "../../model/readerSession.model.js";
import { readerResources } from "../../schema/readerResource.schema.js";
import { readerSessions } from "../../schema/readerSession.schema.js";
import { users } from "../../schema/user.schema.js";
import { createAccessToken } from "../../utils/token.utils.js";
import { createTestDatabase } from "../database/database.js";

const state = vi.hoisted(() => ({ current: undefined as Record<PropertyKey, unknown> | undefined }));
vi.mock("../../db/client.js", () => ({
  database: new Proxy({}, {
    get(_target, property) {
      if (!state.current) throw new Error("Test database has not been initialized");
      const value = Reflect.get(state.current, property, state.current) as unknown;
      return typeof value === "function" ? value.bind(state.current) : value;
    },
  }),
}));

describe("ReaderSessionModel", () => {
  let client: PGlite;
  let db: Awaited<ReturnType<typeof createTestDatabase>>["database"];
  let owner: ReaderOwner;
  let other: ReaderOwner;
  let failAtStatement: number | undefined;
  type Statement = { text: string; params: unknown[]; options: { arrayMode?: boolean } };
  const resources = new ReaderResourceModel();
  const sessions = new ReaderSessionModel();
  const input = { sourceType: "url", url: "https://example.com/article", sourceDomain: "example.com", title: "Article" } as const;
  const position = { progress: 45, scrollOffset: 2400, pageNumber: null } as const;
  const opening = { from: "not_started", to: "reading" } as const;
  const createResource = () => resources.create(owner, input);
  async function open(resourceId: string) {
    const visit = await sessions.open(owner, resourceId, opening);
    expect(visit).not.toBeNull();
    return visit!;
  }

  beforeEach(async () => {
    ({ client, database: db } = await createTestDatabase());
    failAtStatement = undefined;
    // Shared PGlite utilities lack batch(). Keep the real Neon Drizzle batch builder,
    // replacing only its lazy transport with actual PGlite queries/transactions.
    const transport = {
      query(text: string, params: unknown[], options: Statement["options"] = {}) {
        return { text, params, options,
          then(resolve: (result: unknown) => unknown, reject: (error: unknown) => unknown) {
            return client.query(text, params, { rowMode: options.arrayMode ? "array" : "object" }).then(resolve, reject);
          },
        };
      },
      transaction(statements: Statement[]) {
        return client.transaction(async (tx) => {
          const results = [];
          for (const [index, statement] of statements.entries()) {
            if (index === failAtStatement) throw new Error("Injected batch failure");
            results.push(await tx.query(statement.text, statement.params, { rowMode: statement.options.arrayMode ? "array" : "object" }));
          }
          return results;
        });
      },
    };
    state.current = neonDrizzle({ client: transport as unknown as NeonQueryFunction<false, false> }) as unknown as Record<PropertyKey, unknown>;
    const records = await db.insert(users).values(["one", "two"].map((name) => ({ email: `${name}@example.com`, password: "hash" }))).returning();
    owner = { userId: records[0]!.id };
    other = { userId: records[1]!.id };
  });
  afterEach(async () => {
    if (client) await client.close();
    state.current = undefined;
  });

  it("should save progress, status, failure code, and modification time for an open session", async () => {
    const resource = await createResource();
    const visit = await open(resource.id);
    const before = await resources.findById(owner, resource.id);
    expect(await sessions.setStatus(owner, visit.id, "failed", "unavailable"))
      .toMatchObject({ status: "failed", failureCode: "unavailable" });
    const progress = await sessions.updateProgress(owner, visit.id, position, 0);
    expect(progress).toMatchObject({ ...position, status: "failed", failureCode: "unavailable" });
    expect(progress!.updatedAt.getTime()).toBeGreaterThanOrEqual(visit.updatedAt.getTime());
    const changed = await sessions.setStatus(owner, visit.id, "active");
    expect(changed).toMatchObject({ ...position, status: "active", failureCode: null });
    expect(changed!.updatedAt.getTime()).toBeGreaterThanOrEqual(progress!.updatedAt.getTime());
    expect(await sessions.findById(owner, visit.id)).toEqual(changed);
    expect(await resources.findById(owner, resource.id)).toEqual(before);
    expect(await sessions.updateProgress(owner, crypto.randomUUID(), position, 0)).toBeNull();
    expect(await sessions.setStatus(owner, crypto.randomUUID(), "active")).toBeNull();
  });

  it("should prevent reading or changing another user's records", async () => {
    const resource = await createResource();
    const visit = await open(resource.id);
    expect(await sessions.open(other, resource.id, opening)).toBeNull();
    expect(await sessions.findById(other, visit.id)).toBeNull();
    expect(await sessions.findLatestSession(other, resource.id)).toBeNull();
    expect(await sessions.recent(other)).toEqual([]);
    expect(await sessions.updateProgress(other, visit.id, position, 0)).toBeNull();
    expect(await sessions.setStatus(other, visit.id, "failed", "unavailable")).toBeNull();
    expect(await sessions.end(other, visit.id)).toBeNull();
    expect(await sessions.findById(owner, visit.id)).toEqual(visit);
  });

  it("should open a session with defaults and set the resource's access time to its start time", async () => {
    const resource = await createResource();
    expect(await sessions.findLatestSession(owner, resource.id)).toBeNull();
    const visit = await open(resource.id);
    expect(visit).toMatchObject({ userId: owner.userId, resourceId: resource.id, initialProgress: 0, progress: 0,
      scrollOffset: null, pageNumber: null, status: "active", failureCode: null, endedAt: null });
    expect(visit.updatedAt).toEqual(visit.createdAt);
    expect(await resources.findById(owner, resource.id)).toMatchObject({ status: "reading", lastAccessedAt: visit.createdAt });
    const exact = await client.query("SELECT r.last_accessed_at = s.created_at AS synchronized FROM reader_resources r JOIN reader_sessions s ON s.resource_id=r.id WHERE s.id=$1", [visit.id]);
    expect(exact.rows).toEqual([{ synchronized: true }]);
  });

  it.each([
    { status: "active", progress: 45, failureCode: null },
    { status: "failed", progress: 60, failureCode: "unavailable" },
    { status: "completed", progress: 100, failureCode: null },
  ] as const)("should copy the previous $status session's reading state and end that session", async (reading) => {
    const resource = await createResource();
    await db.update(readerResources).set({ status: "finished" }).where(eq(readerResources.id, resource.id));
    const first = await open(resource.id);
    await db.update(readerSessions).set({ ...position, ...reading }).where(eq(readerSessions.id, first.id));
    const second = await open(resource.id);
    expect(second.id).not.toBe(first.id);
    expect(second).toMatchObject({ ...position, ...reading, initialProgress: reading.progress, endedAt: null });
    const history = await sessions.findById(owner, first.id);
    expect(history).toMatchObject({ ...position, ...reading, initialProgress: 0, createdAt: first.createdAt, endedAt: expect.any(Date) });
    expect(await sessions.updateProgress(owner, first.id, position, 0)).toBeNull();
    expect(await sessions.setStatus(owner, first.id, "failed", "unavailable")).toBeNull();
    expect(await sessions.findById(owner, first.id)).toEqual(history);
    expect(await sessions.findLatestSession(owner, resource.id)).toEqual(second);
    expect((await resources.findById(owner, resource.id))?.status).toBe("finished");
    if (reading.status === "active")
      expect(await sessions.updateProgress(owner, second.id, { ...position, progress: 20 }, 0)).toMatchObject({ initialProgress: 45, progress: 20 });
  });

  it("should find the latest session when start times match and list history newest first", async () => {
    const resource = await createResource();
    const old = new Date("2025-01-01T00:00:00Z"), recent = new Date("2025-02-01T00:00:00Z");
    const ids = ["00000000-0000-4000-8000-000000000010", "00000000-0000-4000-8000-000000000020"];
    await db.insert(readerSessions).values(ids.map((id) => ({ id, userId: owner.userId, resourceId: resource.id, createdAt: recent, endedAt: recent })));
    const [older] = await db.insert(readerSessions).values({ userId: owner.userId, resourceId: resource.id, createdAt: old, endedAt: old, updatedAt: new Date("2030-01-01") }).returning();
    expect((await sessions.findLatestSession(owner, resource.id))?.id).toBe(ids[1]);
    const history = await sessions.recent(owner);
    expect(history.map((row) => row.createdAt)).toEqual([recent, recent, old]);
    expect(history[2]?.id).toBe(older!.id);
  });

  it("should end a session only once without changing its progress or the resource's access time", async () => {
    const resource = await createResource();
    const visit = await open(resource.id);
    await sessions.updateProgress(owner, visit.id, position, 0);
    const resourceBefore = await resources.findById(owner, resource.id);
    const ended = await sessions.end(owner, visit.id);
    expect(ended).toMatchObject({ ...position, status: "active", endedAt: expect.any(Date) });
    expect(await sessions.end(owner, visit.id)).toEqual(ended);
    expect(await sessions.findLatestSession(owner, resource.id)).toEqual(ended);
    expect(await resources.findById(owner, resource.id)).toEqual(resourceBefore);
    expect(await resources.setStatus(owner, resource.id, "finished")).toMatchObject({ lastAccessedAt: resourceBefore!.lastAccessedAt });
    expect(await sessions.findById(owner, visit.id)).toEqual(ended);
    expect(await sessions.end(owner, crypto.randomUUID())).toBeNull();
  });

  it.each(["pdf", "position"] as const)("should read and update owned sessions independently of source usability (%s)", async (kind) => {
    const resource = await resources.create(owner, kind === "pdf"
      ? { sourceType: "pdf", title: "PDF placeholder", url: null, sourceDomain: null } : input);
    const [visit] = await db.insert(readerSessions).values({ userId: owner.userId, resourceId: resource.id, pageNumber: 2 }).returning();
    expect(await sessions.open(owner, resource.id, opening)).toBeNull();
    expect(await sessions.findById(owner, visit!.id)).toEqual(visit);
    expect((await sessions.recent(owner)).map((row) => row.id)).toContain(visit!.id);
    const readingPosition = { ...position, pageNumber: 2, scrollOffset: null };
    expect(await sessions.updateProgress(owner, visit!.id, readingPosition, 0)).toMatchObject(readingPosition);
    expect(await sessions.setStatus(owner, visit!.id, "failed", "unavailable"))
      .toMatchObject({ ...readingPosition, status: "failed", failureCode: "unavailable" });
    expect(await resources.findById(owner, resource.id)).toEqual(resource);
  });

  it("should reject invalid resource references and allow only one ongoing session per resource", async () => {
    const resource = await createResource();
    for (const values of [{ userId: other.userId, resourceId: resource.id }, { userId: owner.userId, resourceId: crypto.randomUUID() }]) {
      await expect(db.insert(readerSessions).values(values)).rejects.toMatchObject({ cause: { code: "23503" } });
    }
    const visit = await open(resource.id);
    await expect(db.insert(readerSessions).values({ userId: owner.userId, resourceId: resource.id })).rejects.toMatchObject({ cause: { code: "23505" } });
    await sessions.end(owner, visit.id);
    expect((await open(resource.id)).id).not.toBe(visit.id);
  });

  it("should reject values that violate reader_sessions database constraints", async () => {
    const resource = await createResource();
    const visit = await open(resource.id);
    const checks = [
      ["initial_progress=101", "reader_session_initial_progress_check"],
      ["progress=101", "reader_session_progress_check"],
      ["status='paused'", "reader_session_status_check"],
      ["ended_at='2000-01-01T00:00:00Z'", "reader_session_end_check"],
      ["status='completed'", "reader_session_progress_check"],
      ["scroll_offset=-1", "reader_session_position_check"],
      ["page_number=0", "reader_session_position_check"],
      ["status='failed',failure_code='raw-error'", "reader_session_failure_check"],
    ];
    for (const [assignment, constraint] of checks) {
      await expect(client.query(`UPDATE reader_sessions SET ${assignment} WHERE id=$1`, [visit.id])).rejects.toMatchObject({ code: "23514", constraint });
    }
  });

  it("should propagate database constraint errors when updating a session", async () => {
    const resource = await createResource();
    const visit = await open(resource.id);
    await expect(sessions.updateProgress(owner, visit.id, { ...position, progress: 101 }, 0))
      .rejects.toMatchObject({ cause: { code: "23514", constraint: "reader_session_progress_check" } });
    await expect(sessions.setStatus(owner, visit.id, "failed"))
      .rejects.toMatchObject({ cause: { code: "23514", constraint: "reader_session_failure_check" } });
    expect(await sessions.findById(owner, visit.id)).toEqual(visit);
  });

  it("should undo all session-opening changes when the transaction fails", async () => {
    const resource = await createResource();
    const first = await open(resource.id);
    await sessions.updateProgress(owner, first.id, position, 0);
    const historyBefore = await db.select().from(readerSessions);
    const resourceBefore = await resources.findById(owner, resource.id);
    failAtStatement = 3;
    await expect(sessions.open(owner, resource.id, opening)).rejects.toThrow("Injected batch failure");
    expect(await db.select().from(readerSessions)).toEqual(historyBefore);
    expect(await resources.findById(owner, resource.id)).toEqual(resourceBefore);
  });

  it("resumes saved checkpoints, rejects stale writes, and lists only the user's reader resources", async () => {
    const resource = await resources.create(owner, { ...input, content: "Saved text" });
    const reading = await resources.create(owner, { ...input, url: "https://example.com/reading" });
    await resources.setStatus(owner, reading.id, "reading");
    const pdf = await resources.create(owner, { sourceType: "pdf", title: "Pending PDF", url: null, sourceDomain: null });
    await resources.create(other, input);
    await db.insert(articles).values([
      { userId: owner.userId, url: input.url, title: "Extension article", domain: input.sourceDomain,
        content: "private article content", readingProgress: 25 },
      { userId: owner.userId, url: "https://example.com/legacy", title: "Legacy article", domain: input.sourceDomain },
      { userId: other.userId, url: input.url, title: "Another user's article", domain: input.sourceDomain },
    ]);
    const app = createApp();
    const token = await createAccessToken(owner.userId);
    const authenticate = (call: request.Test) => call.set("Authorization", `Bearer ${token}`);
    const resume = () => authenticate(request(app).post("/reader/sessions")).send({ resourceId: resource.id }).expect(200);
    const first = (await resume()).body;
    expect(first).toMatchObject({ progress: 0, revision: 0, scrollOffset: null });
    expect((await resume()).body.id).toBe(first.id);
    const save = (sessionId: string, body: object) => authenticate(request(app).patch(`/reader/sessions/${sessionId}/progress`)).send(body);
    const update = { ...position, revision: 0 };
    const attempts = await Promise.all([save(first.id, update).expect(200), save(first.id, update).expect(200)]);
    for (const attempt of attempts) expect(attempt.body).toMatchObject({ ...position, revision: 1 });
    await save(first.id, { ...update, progress: 10 }).expect(409);
    expect((await resume()).body).toMatchObject({ ...position, id: first.id, revision: 1 });

    await sessions.setStatus(owner, first.id, "failed", "expired");
    await save(first.id, { ...update, revision: 1 }).expect(409);
    const recovered = (await resume()).body;
    expect(recovered).toMatchObject({ ...position, revision: 0, status: "active" });
    expect(recovered.id).not.toBe(first.id);
    await sessions.end(owner, recovered.id);
    const reopened = (await resume()).body;
    expect(reopened).toMatchObject(position);
    expect(reopened.id).not.toBe(recovered.id);
    await save(recovered.id, { ...update, progress: 10 }).expect(400);

    const path = "/reader/library";
    await request(app).get(path).expect(401);
    const library = (await authenticate(request(app).get(path)).expect(200)).body;
    expect(library).toHaveLength(3);
    expect(library[0]).toEqual({ id: resource.id, title: input.title, domain: input.sourceDomain, type: "article",
      state: "reading", readingProgress: 45, createdAt: expect.any(String), lastOpenedAt: expect.any(String) });
    expect(library).toContainEqual(expect.objectContaining({ id: pdf.id, type: "pdf", lastOpenedAt: null }));
    expect(library).toContainEqual(expect.objectContaining({ id: reading.id, state: "reading", readingProgress: 0, lastOpenedAt: null }));
    await request(app).post("/reader/sessions").send({ resourceId: resource.id })
      .set("Authorization", `Bearer ${await createAccessToken(other.userId)}`).expect(404);
    await authenticate(request(app).post("/reader/sessions")).send({ resourceId: pdf.id }).expect(409, { error: { message: "PDF upload is not ready" } });
    await resources.delete(owner, resource.id);
    await save(reopened.id, update).expect(404);
    await authenticate(request(app).post("/reader/sessions").send({ resourceId: resource.id })).expect(404);
  });

  it("saves, reads, and looks up owned snapshots without replacing saved text", async () => {
    const app = request(createApp());
    const token = await createAccessToken(owner.userId);
    const otherToken = await createAccessToken(other.userId);
    const auth = (call: request.Test, bearer = token) => call.set("Authorization", `Bearer ${bearer}`);
    const base = "/reader/resources";
    const url = "https://example.com/story?edition=1";
    const content = "First paragraph. ".repeat(1500);

    await app.post(base).send({ url }).expect(401);
    await auth(app.post(base)).send({ url, content }).expect(400);
    await auth(app.post(base)).send({ url, title: "Saved article", content, userId: other.userId }).expect(400);
    await auth(app.post(base)).send({ url, title: "Saved article", content: "a".repeat(512 * 1024) }).expect(413);
    await auth(app.post("/api/reader/resources/resolve")).send({ url }).expect(404);
    await auth(app.post(`${base}/resolve`)).send({ url }).expect(404);

    const saved = await auth(app.post(base)).send({ url: `${url}#intro`, title: "Saved article", content })
      .expect(201).expect("Cache-Control", "no-store");
    expect(saved.body).toMatchObject({ id: expect.any(String), url, title: "Saved article", sourceDomain: "example.com",
      status: "not_started", hasContent: true, sourceType: "url" });
    expect(saved.body).not.toHaveProperty("content");
    expect(saved.body).not.toHaveProperty("userId");
    const id = saved.body.id;
    const read = await auth(app.get(`${base}/${id}`)).expect(200).expect("Cache-Control", "no-store");
    expect(read.body).toEqual({ ...saved.body, content });
    await auth(app.get(`${base}/by-url`)).query({ url: `${url}#end` }).expect(200, saved.body);
    await auth(app.get(`${base}/by-url`)).query({ url }).set("Authorization", `Bearer ${otherToken}`).expect(404);
    await auth(app.get(`${base}/${id}`), otherToken).expect(404);
    await auth(app.get(`${base}/by-url`)).query({ url: "file:///example" }).expect(400);
    await auth(app.get(`${base}/bad-id`)).expect(400);
    await auth(app.post(base)).send({ url, title: "Replacement", content: "Replacement text." }).expect(200, saved.body);
  });

  it("fills in missing text and deletes the owned resource and checkpoints from both Library views", async () => {
    const resource = await createResource();
    const visit = await open(resource.id);
    await sessions.updateProgress(owner, visit.id, position, 0);
    await db.insert(articles).values({
      userId: owner.userId, url: input.url, title: "Legacy copy", domain: input.sourceDomain, content: "Legacy text",
    });
    const app = request(createApp());
    const token = await createAccessToken(owner.userId);
    const auth = (call: request.Test) => call.set("Authorization", `Bearer ${token}`);
    const path = `/reader/resources/${resource.id}`;
    const lookup = () => auth(app.get("/reader/resources/by-url")).query({ url: input.url });
    expect((await lookup().expect(200)).body).toMatchObject({ id: resource.id, hasContent: false });
    expect((await auth(app.get(path)).expect(200)).body).toMatchObject({ content: null });
    expect((await auth(app.post("/reader/resources"))
      .send({ url: input.url, title: "New title", content: "Saved text." }).expect(200)).body)
      .toMatchObject({ id: resource.id, title: input.title, status: "reading", hasContent: true });
    expect(await sessions.findById(owner, visit.id)).toMatchObject(position);
    const list = () => auth(app.get("/reader/library"));
    const pages = () => auth(app.get("/reader/library/pages"));
    expect((await list().expect(200)).body).toHaveLength(1);
    expect((await pages().expect(200)).body.pages.reading.total).toBe(1);

    await app.delete(path).expect(401);
    await app.delete(path).set("Authorization", `Bearer ${await createAccessToken(other.userId)}`).expect(404);
    await auth(app.delete(path)).expect(204);
    await auth(app.delete(path)).expect(404);
    await auth(app.get(path)).expect(404);
    await lookup().expect(404);
    expect(await sessions.findById(owner, visit.id)).toBeNull();
    expect(await db.select().from(articles)).toHaveLength(1);
    await list().expect(200, []);
    expect((await pages().expect(200)).body.pages.reading.total).toBe(0);
  });

  it("opens an owned Reader resource, saves a checkpoint, and closes the reading session", async () => {
    const app = request(createApp());
    const token = await createAccessToken(owner.userId);
    const otherToken = await createAccessToken(other.userId);
    const auth = (call: request.Test, bearer = token) => call.set("Authorization", `Bearer ${bearer}`);
    const base = "/reader";
    const content = "First paragraph.\n\n<script>Text, never markup.</script>";
    const { id: resourceId } = await resources.create(owner, { ...input, title: "Saved article", content });
    await auth(app.post(`${base}/sessions`), otherToken).send({ resourceId }).expect(404);

    const opened = await auth(app.post(`${base}/sessions`)).send({ resourceId }).expect(200);
    expect(opened.body.resource).toEqual({ id: resourceId, title: "Saved article", sourceDomain: "example.com", content });

    const path = `${base}/sessions/${opened.body.id}`;
    await app.get(path).expect(401);
    await auth(app.get(`${base}/sessions/invalid`)).expect(400);
    await auth(app.get(path), otherToken).expect(404);
    await auth(app.patch(`${path}/progress`), otherToken).send({ progress: 50, scrollOffset: 160, revision: 0 }).expect(404);
    await auth(app.delete(path), otherToken).expect(404);
    await auth(app.get(path)).expect(200, opened.body).expect("Cache-Control", "no-store");
    await auth(app.patch(`${path}/progress`)).send({ progress: 101, scrollOffset: 160, revision: 0 }).expect(400);
    const saved = await auth(app.patch(`${path}/progress`)).send({ progress: 50, scrollOffset: 160, revision: 0 }).expect(200);
    expect(saved.body).toMatchObject({ progress: 50, scrollOffset: 160, pageNumber: null, revision: 1 });
    await auth(app.patch(`${path}/progress`)).send({ progress: 60, scrollOffset: null, pageNumber: 1, revision: 1 }).expect(400);
    await auth(app.patch(`${path}/progress`)).send({ progress: 60, scrollOffset: 160, revision: 0 }).expect(409);
    await auth(app.delete(path)).expect(204);
    await auth(app.delete(path)).expect(204);
    await auth(app.patch(`${path}/progress`)).send({ progress: 60, scrollOffset: 200, revision: 1 }).expect(400);
    const resumed = await auth(app.post(`${base}/sessions`)).send({ resourceId }).expect(200);
    expect(resumed.body).toMatchObject({ progress: 50, scrollOffset: 160 });
    expect(resumed.body.id).not.toBe(opened.body.id);
  });

  it("opens by Reader resource ID and leaves legacy articles outside the Reader", async () => {
    const [legacy] = await db.insert(articles).values({
      userId: owner.userId, url: input.url, title: "Legacy article", domain: input.sourceDomain, content: "Legacy text",
    }).returning();
    const resource = await createResource();
    const app = request(createApp());
    const token = await createAccessToken(owner.userId);
    const auth = (call: request.Test) => call.set("Authorization", `Bearer ${token}`);
    const open = (id: string) => auth(app.post("/reader/sessions")).send({ resourceId: id });

    await open(legacy!.id).expect(404);
    await open(resource.id).expect(409).expect(({ body }) => {
      expect(body.error.code).toBe("article_content_not_saved");
    });
    await auth(app.post(`/reader/resources/${resource.id}/resume`)).expect(404);
    await auth(app.post("/api/reader/sessions")).send({ resourceId: resource.id }).expect(404);
    expect(await sessions.findLatestSession(owner, resource.id)).toBeNull();
    expect((await resources.findById(owner, resource.id))?.content).toBeNull();
  });

  // PGlite serializes transactions: these are integration checks, not proof of
  // production PostgreSQL concurrency safety across independent connections.
  it.each([false, true])("should preserve progress and allow only one ongoing session when requests overlap (progress first: %s)", async (progressFirst) => {
    const resource = await createResource();
    const first = await open(resource.id);
    await sessions.updateProgress(owner, first.id, position, 0);
    const opened = await Promise.all([open(resource.id), open(resource.id)]);
    expect(new Set(opened.map((row) => row.id)).size).toBe(2);
    expect(opened.every((row) => row.initialProgress === 45 && row.progress === 45)).toBe(true);
    const previous = (await sessions.findLatestSession(owner, resource.id))!;
    await Promise.all(progressFirst
      ? [sessions.updateProgress(owner, previous.id, { ...position, progress: 60 }, 0), open(resource.id)]
      : [open(resource.id), sessions.updateProgress(owner, previous.id, { ...position, progress: 60 }, 0)]);
    const ended = await sessions.findById(owner, previous.id);
    const latest = await sessions.findLatestSession(owner, resource.id);
    expect(ended?.endedAt).toBeInstanceOf(Date);
    expect(latest).toMatchObject({ initialProgress: ended!.progress, progress: ended!.progress, scrollOffset: ended!.scrollOffset });
    expect(await db.select().from(readerSessions).where(and(eq(readerSessions.resourceId, resource.id), isNull(readerSessions.endedAt)))).toHaveLength(1);
    expect(await db.select().from(readerSessions)).toHaveLength(4);
    expect((await resources.findById(owner, resource.id))?.lastAccessedAt).toEqual(latest?.createdAt);
  });

  it("returns five per status and continues in either order with microsecond precision and ID ties", async () => {
    const categories = readerResources.status.enumValues;
    await db.insert(readerResources).values(categories.flatMap((status, category) =>
      Array.from({ length: 7 }, (_, index) => ({
        ...input, userId: owner.userId, status, title: `${status} ${index}`,
        id: `00000000-0000-4000-8000-${category}${String(index).padStart(11, "0")}`,
        url: `https://example.com/${status}/${index}`,
        createdAt: sql`${`2026-10-01T00:00:00.00000${Math.floor(index / 2)}Z`}::timestamptz`,
      })),
    ));
    const app = request(createApp());
    const token = await createAccessToken(owner.userId);
    const path = "/reader/library/pages";
    const get = (query: Record<string, string> = {}) =>
      app.get(path).query(query).set("Authorization", `Bearer ${token}`);
    await app.get(path).expect(401);

    for (const sort of ["newest", "oldest"] as const) {
      const order = sort === "newest" ? [6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6];
      const { body } = await get(sort === "newest" ? {} : { sort }).expect(200);
      expect(body.sources).toEqual(["example.com"]);
      for (const status of categories) {
        const page = body.pages[status];
        expect(page).toMatchObject({
          total: 7, nextCursor: expect.any(String),
          items: order.slice(0, 5).map((index) => expect.objectContaining({ title: `${status} ${index}`, state: status })),
        });
        expect(page.items[0]).not.toHaveProperty("cursorAt");
        const next = await get({ status, sort, cursor: page.nextCursor }).expect(200);
        expect(next.body).toEqual({
          status, total: 7, nextCursor: null,
          items: order.slice(5).map((index) => expect.objectContaining({ title: `${status} ${index}`, state: status })),
        });
      }
      const cursor = body.pages.reading.nextCursor;
      await get({ sort, cursor }).expect(400);
      await get({ sort, status: "finished", cursor }).expect(400);
      await get({ sort: sort === "newest" ? "oldest" : "newest", status: "reading", cursor }).expect(400);
      await get({ sort, status: "reading", cursor, source: "example.com" }).expect(400);
      await get({ sort, status: "reading", cursor, type: "article" }).expect(400);
    }
    await get({ status: "reading", cursor: "bad" }).expect(400);
    await get({ sort: "invalid" }).expect(400);
  });

  it("filters saved resources before pagination and scopes results and sources to the owner", async () => {
    await db.insert(readerResources).values([
      ...Array.from({ length: 6 }, (_, index) => ({
        ...input, userId: owner.userId, url: `https://other.example/${index}`, sourceDomain: "other.example",
        title: `Unfiltered ${index}`, createdAt: new Date("2026-11-01"), lastAccessedAt: new Date("2026-11-01"),
      })),
      { ...input, userId: owner.userId, url: "https://example.com/finished", title: "Finished resource", status: "finished" },
      { ...input, userId: other.userId, url: "https://private.example/story", sourceDomain: "private.example", title: "Private" },
    ]);
    const resource = await createResource();
    const pdf = await resources.create(owner, { sourceType: "pdf", title: "Pending PDF", url: null, sourceDomain: null });
    const app = request(createApp());
    const token = await createAccessToken(owner.userId);
    const get = (query: Record<string, string>) =>
      app.get("/reader/library/pages").query(query).set("Authorization", `Bearer ${token}`);
    const filtered = await get({ type: "article", source: "example.com" }).expect(200);
    expect(filtered.body.sources).toEqual(["Uploaded PDF", "example.com", "other.example"]);
    expect(filtered.body.pages.not_started).toEqual({
      items: [expect.objectContaining({ id: resource.id, title: input.title })], total: 1, nextCursor: null,
    });
    expect(filtered.body.pages.finished).toMatchObject({
      items: [expect.objectContaining({ title: "Finished resource" })], total: 1, nextCursor: null,
    });
    expect(filtered.body.pages.reading).toEqual({ items: [], total: 0, nextCursor: null });
    const documents = await get({ type: "pdf" }).expect(200);
    expect(documents.body.pages.not_started).toMatchObject({ items: [expect.objectContaining({ id: pdf.id })], total: 1 });
  });
});
