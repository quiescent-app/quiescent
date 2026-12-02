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
  ] as const)("should start a fresh visit from the ended $status session's position", async (reading) => {
    const resource = await createResource();
    await db.update(readerResources).set({ status: "finished" }).where(eq(readerResources.id, resource.id));
    const first = await open(resource.id);
    await db.update(readerSessions).set({ ...position, ...reading }).where(eq(readerSessions.id, first.id));
    const history = await sessions.end(owner, first.id);
    const second = await open(resource.id);
    expect(second.id).not.toBe(first.id);
    expect(second).toMatchObject({ ...position, progress: reading.progress, status: "active", failureCode: null,
      initialProgress: reading.progress, progressRevision: 0, endedAt: null });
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
    await sessions.end(owner, visit!.id);
    expect(await sessions.open(owner, resource.id, opening)).toBeNull();
  });

  it("should reject invalid resource references and allow only one ongoing session per resource", async () => {
    const resource = await createResource();
    for (const values of [{ userId: other.userId, resourceId: resource.id }, { userId: owner.userId, resourceId: crypto.randomUUID() }]) {
      await expect(db.insert(readerSessions).values(values)).rejects.toMatchObject({ cause: { code: "23503" } });
    }
    const visit = await open(resource.id);
    await expect(db.insert(readerSessions).values({ userId: owner.userId, resourceId: resource.id })).rejects.toMatchObject({ cause: { code: "23505" } });
    const resourceBefore = await resources.findById(owner, resource.id);
    expect(await sessions.open(owner, resource.id, opening)).toBeNull();
    expect(await sessions.findById(owner, visit.id)).toEqual(visit);
    expect(await resources.findById(owner, resource.id)).toEqual(resourceBefore);
    await sessions.end(owner, visit.id);
    expect((await open(resource.id)).id).not.toBe(visit.id);
  });

  it("resumes an orphaned visit from its checkpoint without letting a stale retry close the replacement", async () => {
    const resource = await createResource();
    const original = await open(resource.id);
    await sessions.updateProgress(owner, original.id, position, 0);

    const app = request(createApp());
    const token = await createAccessToken(owner.userId);
    const otherToken = await createAccessToken(other.userId);
    const resume = (bearer = token) => app.post(`/reader/resources/${resource.id}/resume`).set("Authorization", `Bearer ${bearer}`);
    const conflict = (await resume().expect(409)).body;
    expect(conflict.error).toMatchObject({ openSessionId: original.id });
    await resume().send({ replaceSessionId: "invalid" }).expect(400);
    await resume(otherToken).send({ replaceSessionId: original.id }).expect(404);

    const resumed = (await resume().send({ replaceSessionId: original.id }).expect(200)).body;
    expect(resumed.id).not.toBe(original.id);
    expect(resumed).toMatchObject({ ...position, initialProgress: position.progress, progressRevision: 0, endedAt: null });
    expect(await sessions.findById(owner, original.id)).toMatchObject({ ...position, endedAt: expect.any(Date) });

    const stale = await resume().send({ replaceSessionId: original.id }).expect(409);
    expect(stale.body.error).toMatchObject({ openSessionId: resumed.id });
    expect(await sessions.findById(owner, resumed.id)).toMatchObject({ ...position, endedAt: null });
  });

  it("leaves a visit open when replacing it rolls back", async () => {
    const resource = await createResource();
    const original = await open(resource.id);
    await sessions.updateProgress(owner, original.id, position, 0);
    const historyBefore = await db.select().from(readerSessions);

    failAtStatement = 2;
    await expect(sessions.open(owner, resource.id, null, original.id)).rejects.toThrow("Injected batch failure");
    expect(await db.select().from(readerSessions)).toEqual(historyBefore);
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
    await sessions.end(owner, first.id);
    const historyBefore = await db.select().from(readerSessions);
    const resourceBefore = await resources.findById(owner, resource.id);
    failAtStatement = 3;
    await expect(sessions.open(owner, resource.id, opening)).rejects.toThrow("Injected batch failure");
    expect(await db.select().from(readerSessions)).toEqual(historyBefore);
    expect(await resources.findById(owner, resource.id)).toEqual(resourceBefore);
  });

  it("resumes saved checkpoints, rejects stale writes, and lists only the user's reader resources", async () => {
    const resource = await createResource();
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
    const resume = (status = 200) => authenticate(request(app).post(`/reader/resources/${resource.id}/resume`)).expect(status);
    const first = (await resume()).body;
    expect(first).toMatchObject({
      id: expect.any(String), resourceId: resource.id, progress: 0, progressRevision: 0,
      pageNumber: null, scrollOffset: null, status: "active", endedAt: null,
    });
    const created = await sessions.findById(owner, first.id);
    expect(first).toEqual(JSON.parse(JSON.stringify(created)));
    const save = (sessionId: string, body: object) => authenticate(request(app).patch(`/reader/sessions/${sessionId}/progress`)).send(body);
    const update = { ...position, revision: first.progressRevision };
    await save(first.id, { ...update, end: "true" }).expect(400);
    const attempts = await Promise.all([save(first.id, update).expect(200), save(first.id, update).expect(200)]);
    for (const attempt of attempts) expect(attempt.body).toMatchObject({ ...position, progressRevision: 1 });
    await save(first.id, { ...update, progress: 10 }).expect(409);
    const final = { ...position, scrollOffset: 200 };
    const finish = { ...final, revision: first.progressRevision, end: true };
    const ended = (await save(first.id, finish).expect(200)).body;
    expect(ended).toMatchObject({ ...final, progressRevision: 2, endedAt: expect.any(String) });
    expect(ended).toEqual(JSON.parse(JSON.stringify(await sessions.findById(owner, first.id))));
    await save(first.id, finish).expect(200, ended);
    await save(first.id, { ...update, revision: 2 }).expect(400);

    const second = (await resume()).body;
    expect(second).toMatchObject({ ...final, progressRevision: 0, status: "active", endedAt: null });
    expect(second.id).not.toBe(first.id);
    await sessions.setStatus(owner, second.id, "failed", "expired");
    await save(second.id, { ...final, revision: second.progressRevision }).expect(409);
    await resume(409);
    expect((await sessions.findById(owner, second.id))?.endedAt).toBeNull();
    await sessions.end(owner, second.id);
    const recovered = (await resume()).body;
    expect(recovered).toMatchObject({ ...final, progressRevision: 0, status: "active" });
    expect(recovered.id).not.toBe(second.id);
    expect((await sessions.findById(owner, second.id))?.endedAt).toBeInstanceOf(Date);
    const finalWithoutScrolling = (await save(recovered.id, { ...final, revision: 0, end: true }).expect(200)).body;
    expect(finalWithoutScrolling).toMatchObject({ ...final, progressRevision: 1, endedAt: expect.any(String) });
    const reopened = (await resume()).body;
    expect(reopened).toMatchObject({ ...final, progressRevision: 0, endedAt: null });
    expect(reopened.id).not.toBe(recovered.id);
    await save(recovered.id, { ...update, progress: 10 }).expect(400);

    const path = "/library";
    await request(app).get(path).expect(401);
    const library = (await authenticate(request(app).get(path)).expect(200)).body;
    expect(library).toHaveLength(2);
    expect(library[0]).toEqual({ id: resource.id, title: input.title, domain: input.sourceDomain, type: "article",
      state: "reading", readingProgress: 45, createdAt: expect.any(String), lastOpenedAt: expect.any(String) });
    expect(library).toContainEqual(expect.objectContaining({ id: pdf.id, type: "pdf", lastOpenedAt: null }));
    await request(app).post(`/reader/resources/${resource.id}/resume`)
      .set("Authorization", `Bearer ${await createAccessToken(other.userId)}`).expect(404);
    await authenticate(request(app).post(`/reader/resources/${pdf.id}/resume`)).expect(409, { error: { message: "PDF upload is not ready" } });
    await resources.delete(owner, resource.id);
    await save(reopened.id, update).expect(404);
    await authenticate(request(app).post(`/reader/resources/${resource.id}/resume`)).expect(404);
  });

  it("keeps 100% progress in Reading until the Library status is explicitly changed", async () => {
    const resource = await createResource();
    const visit = await open(resource.id);
    await sessions.updateProgress(owner, visit.id, { ...position, progress: 100 }, 0);
    const savedCheckpoint = await sessions.findById(owner, visit.id);
    const app = request(createApp());
    const token = await createAccessToken(owner.userId);
    const otherToken = await createAccessToken(other.userId);
    const path = `/reader/resources/${resource.id}/status`;
    const update = (status: string, bearer = token) =>
      app.patch(path).set("Authorization", `Bearer ${bearer}`).send({ status });
    const list = () => app.get("/library").set("Authorization", `Bearer ${token}`).expect(200);

    expect((await list()).body[0]).toMatchObject({ id: resource.id, state: "reading", readingProgress: 100 });
    await app.patch(path).send({ status: "reading" }).expect(401);
    await update("reading", otherToken).expect(404);
    await update("unknown").expect(400);

    for (const status of ["reading", "finished", "not_started"]) {
      await update(status).expect(200, { status });
      expect((await list()).body[0]).toMatchObject({ id: resource.id, state: status, readingProgress: 100 });
    }
    expect(await sessions.findById(owner, visit.id)).toEqual(savedCheckpoint);
    await sessions.end(owner, visit.id);

    const reopened = await app.post(`/reader/resources/${resource.id}/resume`)
      .set("Authorization", `Bearer ${token}`).expect(200);
    expect(reopened.body).toMatchObject({ progress: 100, scrollOffset: position.scrollOffset });
    expect((await list()).body[0]).toMatchObject({ id: resource.id, state: "reading", readingProgress: 100 });
    await sessions.updateProgress(owner, reopened.body.id, { ...position, scrollOffset: 200, progress: 100 }, reopened.body.progressRevision);
    expect((await list()).body[0]).toMatchObject({ id: resource.id, state: "reading", readingProgress: 100 });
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
    expect(read.body).toEqual({ ...saved.body, content, contentFormat: "text" });
    await auth(app.get(`${base}/by-url`)).query({ url: `${url}#end` }).expect(200, saved.body);
    await auth(app.get(`${base}/by-url`)).query({ url }).set("Authorization", `Bearer ${otherToken}`).expect(404);
    await auth(app.get(`${base}/${id}`), otherToken).expect(404);
    await auth(app.get(`${base}/by-url`)).query({ url: "file:///example" }).expect(400);
    await auth(app.get(`${base}/bad-id`)).expect(400);
    await auth(app.post(base)).send({
      url, title: "Replacement", content: "<p>Replacement HTML.</p>", contentFormat: "html",
    }).expect(200, saved.body);
    await auth(app.get(`${base}/${id}`)).expect(200, read.body);
  });

  it("sanitizes article HTML before storing it and rejects empty or unknown formats", async () => {
    const app = request(createApp());
    const token = await createAccessToken(owner.userId);
    const auth = (call: request.Test) => call.set("Authorization", `Bearer ${token}`);
    const base = "/reader/resources";
    const snapshot = { url: "https://publisher.example/story", title: "Article", contentFormat: "html" };

    await auth(app.post(base)).send({ ...snapshot, contentFormat: "markdown", content: "Story." }).expect(400);
    await auth(app.post(base)).send({ ...snapshot, content: "<p>&nbsp;</p><script>discard</script>" }).expect(400);
    const article = '<h1>Headline</h1><p style="display:none" onclick="discard">Read <strong>this</strong>. ' +
      '<a href="javascript:void(0)">Bad link</a> and <a href="https://publisher.example/next">Next</a>.</p>' +
      '<form><input value="discard"></form><script>discard</script><iframe src="https://other.example"></iframe>' +
      '<figure><img src="https://publisher.example/image.png" alt="A bird" width="640" height="360" srcset="ignored" onerror="discard">' +
      '<img src="data:image/png;base64,AAAA"><figcaption>A bird in flight</figcaption></figure>';
    const saved = await auth(app.post(base)).send({ ...snapshot, content: article }).expect(201);
    const resource = await auth(app.get(`${base}/${saved.body.id}`)).expect(200);
    expect(resource.body).toMatchObject({
      contentFormat: "html",
      content: '<h2>Headline</h2><p>Read <strong>this</strong>. <a>Bad link</a> and ' +
        '<a href="https://publisher.example/next">Next</a>.</p><figure>' +
        '<img src="https://publisher.example/image.png" alt="A bird" width="640" height="360" />' +
        '<figcaption>A bird in flight</figcaption></figure>',
    });
  });

  it("returns 404 for the retired Articles endpoints", async () => {
    const app = request(createApp());
    const token = await createAccessToken(owner.userId);
    await app.get("/articles/by-url").query({ url: input.url }).set("Authorization", `Bearer ${token}`).expect(404);
    await app.post("/articles").set("Authorization", `Bearer ${token}`).send(input).expect(404);
  });

  it("fills in missing content and deletes the owned resource and checkpoints from the Library", async () => {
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
    expect((await auth(app.get(path)).expect(200)).body).toMatchObject({ content: null, contentFormat: "text" });
    const content = "<p>Saved <strong>article</strong>.</p>";
    expect((await auth(app.post("/reader/resources"))
      .send({ url: input.url, title: "New title", content, contentFormat: "html" }).expect(200)).body)
      .toMatchObject({ id: resource.id, title: input.title, status: "reading", hasContent: true });
    expect((await auth(app.get(path)).expect(200)).body).toMatchObject({ content, contentFormat: "html" });
    expect(await sessions.findById(owner, visit.id)).toMatchObject(position);
    const list = () => auth(app.get("/library"));
    expect((await list().expect(200)).body).toHaveLength(1);

    await app.delete(path).expect(401);
    await app.delete(path).set("Authorization", `Bearer ${await createAccessToken(other.userId)}`).expect(404);
    await auth(app.delete(path)).expect(204);
    await auth(app.delete(path)).expect(404);
    await auth(app.get(path)).expect(404);
    await lookup().expect(404);
    expect(await sessions.findById(owner, visit.id)).toBeNull();
    expect(await db.select().from(articles)).toHaveLength(1);
    await list().expect(200, []);
  });

  // PGlite serializes transactions: these are integration checks, not proof of
  // production PostgreSQL concurrency safety across independent connections.
  it("should start only one new session when open requests overlap", async () => {
    const resource = await createResource();
    const first = await open(resource.id);
    await sessions.updateProgress(owner, first.id, position, 0);
    const ended = await sessions.end(owner, first.id);
    const attempts = await Promise.all([
      sessions.open(owner, resource.id, opening),
      sessions.open(owner, resource.id, opening),
    ]);
    expect(attempts.filter((session) => session === null)).toHaveLength(1);
    const latest = attempts.find((session) => session !== null);
    expect(latest).toMatchObject({ ...position, initialProgress: 45, endedAt: null });
    expect(await sessions.findById(owner, first.id)).toEqual(ended);
    expect(await sessions.findLatestSession(owner, resource.id)).toEqual(latest);
    expect(await db.select().from(readerSessions).where(and(eq(readerSessions.resourceId, resource.id), isNull(readerSessions.endedAt)))).toHaveLength(1);
    expect(await db.select().from(readerSessions)).toHaveLength(2);
    expect((await resources.findById(owner, resource.id))?.lastAccessedAt).toEqual(latest?.createdAt);
  });

  it("returns every matching Library item in the requested save-date order", async () => {
    await db.insert(readerResources).values(Array.from({ length: 7 }, (_, index) => ({
      ...input, userId: owner.userId, title: `Article ${index}`,
      id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
      url: `https://example.com/${index}`,
      createdAt: sql`${`2026-10-01T00:00:00.00000${Math.floor(index / 2)}Z`}::timestamptz`,
    })));
    const app = request(createApp());
    const token = await createAccessToken(owner.userId);
    const get = (sort: string) =>
      app.get("/library").query({ sort, type: "article" }).set("Authorization", `Bearer ${token}`);

    for (const sort of ["newest", "oldest"]) {
      const order = sort === "newest" ? [6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6];
      const { body } = await get(sort).expect(200);
      expect(body).toEqual(order.map((index) =>
        expect.objectContaining({ title: `Article ${index}`, state: "not_started" })));
    }
    await get("invalid").expect(400);
  });

  it("filters saved resources by type and source within the owner's Library", async () => {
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
      app.get("/library").query(query).set("Authorization", `Bearer ${token}`);
    await app.get("/library").query({ type: "pdf" }).expect(401);
    const filtered = await get({ type: "article", source: "example.com" }).expect(200);
    expect(filtered.body).toHaveLength(2);
    expect(filtered.body).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: resource.id, title: input.title, state: "not_started" }),
      expect.objectContaining({ title: "Finished resource", state: "finished" }),
    ]));
    const documents = await get({ type: "pdf" }).expect(200);
    expect(documents.body).toEqual([expect.objectContaining({ id: pdf.id, type: "pdf" })]);
    await get({ source: "Uploaded PDF" }).expect(200, documents.body);
    await get({ source: "private.example" }).expect(200, []);
    await get({ type: "video" }).expect(400);
    await get({ source: "" }).expect(400);
  });
});
