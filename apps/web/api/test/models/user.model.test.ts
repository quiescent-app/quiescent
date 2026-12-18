import type { PGlite } from "@electric-sql/pglite";
import { sql } from "drizzle-orm";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createApp } from "../../app.js";
import { welcomeGuide } from "../../content/welcome-guide.js";
import { UserModel } from "../../model/user.model.js";
import { readerResources } from "../../schema/readerResource.schema.js";
import { getWebOrigin } from "../../utils/web-origin.js";
import { createTestDatabase } from "../database/database.js";

const databaseState = vi.hoisted(() => ({
  current: undefined as Record<PropertyKey, unknown> | undefined,
}));

vi.mock("../../db/client.js", () => ({
  database: new Proxy(
    {},
    {
      get(_target, property) {
        const current = databaseState.current;
        if (!current) throw new Error("Test database has not been initialized");
        const value = Reflect.get(current, property, current) as unknown;
        return typeof value === "function" ? value.bind(current) : value;
      },
    },
  ),
}));

describe("UserModel", () => {
  let client: PGlite;
  let database: Awaited<ReturnType<typeof createTestDatabase>>["database"];
  let model: UserModel;

  beforeEach(async () => {
    ({ client, database } = await createTestDatabase());
    databaseState.current = database as unknown as Record<PropertyKey, unknown>;
    model = new UserModel();
  });

  afterEach(async () => {
    if (client) await client.close();
    databaseState.current = undefined;
  });

  it("should create and return a user with database-generated fields", async () => {
    const beforeCreate = new Date();

    const user = await model.create({
      email: "reader@example.com",
      password: "$hash$already-created-by-service",
    });

    expect(user.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    ); // UUID
    expect(user.email).toBe("reader@example.com");
    expect(user.displayName).toBeNull();
    expect(user.password).toBe("$hash$already-created-by-service");
    expect(user.createdAt.getTime()).toBeGreaterThanOrEqual(beforeCreate.getTime());
    expect(user.updatedAt.getTime()).toBeGreaterThanOrEqual(beforeCreate.getTime());
  });

  it("should find users by email and id", async () => {
    const created = await model.create({
      email: "reader@example.com",
      password: "stored-hash",
    });

    await expect(model.findByEmail(created.email)).resolves.toEqual(created);
    await expect(model.findById(created.id)).resolves.toEqual(created);
  });

  it("should return null when a user does not exist", async () => {
    await expect(model.findByEmail("missing@example.com")).resolves.toBeNull();
    await expect(
      model.findById("00000000-0000-4000-8000-000000000000"),
    ).resolves.toBeNull();
  });

  it("should update a display name for a known user and return null for an unknown user", async () => {
    const created = await model.create({
      email: "reader@example.com",
      password: "stored-hash",
    });

    const updated = await model.updateDisplayName(created.id, "Reader One");
    expect(updated?.displayName).toBe("Reader One");
    expect(updated?.updatedAt.getTime()).toBeGreaterThanOrEqual(created.updatedAt.getTime());
    await expect(
      model.updateDisplayName("00000000-0000-0000-0000-000000000000", "Reader One"),
    ).resolves.toBeNull();
  });

  it("should seed only one article for concurrent attempts to create the same account", async () => {
    const credentials = { email: "reader@example.com", password: "stored-hash" };
    const results = await Promise.allSettled([
      model.createWithArticle(credentials, welcomeGuide),
      model.createWithArticle(credentials, welcomeGuide),
    ]);

    expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    expect(results).toContainEqual(expect.objectContaining({
      status: "rejected",
      reason: expect.objectContaining({ cause: expect.objectContaining({ code: "23505", constraint: "users_email_unique" }) }),
    }));
    expect(await database.select().from(readerResources)).toHaveLength(1);
  });

  it("should roll back account creation when the article cannot be inserted", async () => {
    const credentials = { email: "reader@example.com", password: "stored-hash" };

    await expect(model.createWithArticle(credentials, { ...welcomeGuide, url: "invalid" })).rejects.toMatchObject({
      cause: { code: "23514", constraint: "reader_resource_source_check" },
    });
    await expect(model.findByEmail(credentials.email)).resolves.toBeNull();
    expect(await database.select().from(readerResources)).toEqual([]);
  });

  it("should show the seeded article at signup and keep it deleted on subsequent login", async () => {
    const app = request(createApp());
    const signUp = (email: string) => app.post("/auth/sign-up").set("origin", getWebOrigin())
      .send({ email, password: "correct-password" });
    const credentials = { email: "reader@example.com", password: "correct-password" };
    const { body: owner } = await signUp(credentials.email).expect(201);
    const { body: other } = await signUp("other@example.com").expect(201);
    const authorization = `Bearer ${owner.accessToken}`;

    const { body: items } = await app.get("/library").set("Authorization", authorization).expect(200);
    expect(items).toEqual([expect.objectContaining({
      title: welcomeGuide.title, domain: "Quiescent", type: "article", state: "not_started",
      readingProgress: 0, createdAt: owner.user.createdAt,
    })]);
    const path = `/reader/resources/${items[0].id}`;
    const { body: article } = await app.get(path).set("Authorization", authorization).expect(200);
    expect(article).toMatchObject({ url: welcomeGuide.url, sourceType: "url", hasContent: true });
    expect(article.content.match(/<h2>/g)).toHaveLength(3);
    await app.get(path).set("Authorization", `Bearer ${other.accessToken}`).expect(404);
    await app.delete(path).set("Authorization", authorization).expect(204);

    const { body: login } = await app.post("/auth/login").set("origin", getWebOrigin()).send(credentials).expect(200);
    await app.get("/library").set("Authorization", `Bearer ${login.accessToken}`).expect(200, []);
  });

  it.each(["email", "password"])(
    "should enforce the non-null constraint for %s",
    async (column) => {
      const email = column === "email" ? null : "reader@example.com";
      const password = column === "password" ? null : "stored-hash";

      await expect(
        database.execute(
          sql`insert into users (email, password) values (${email}, ${password})`,
        ),
      ).rejects.toMatchObject({ cause: { code: "23502" } });
    },
  );
});
