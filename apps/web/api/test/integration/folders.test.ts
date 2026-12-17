import request from "supertest";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createApp } from "../../app.js";
import { readerResources } from "../../schema/readerResource.schema.js";
import { users } from "../../schema/user.schema.js";
import { createAccessToken } from "../../utils/token.utils.js";
import { createTestDatabase } from "../database/database.js";

const state = vi.hoisted(() => ({} as Awaited<ReturnType<typeof createTestDatabase>>));
vi.mock("../../db/client.js", () => state);
vi.mock("../../db/config.js", () => ({ getDatabaseUrl: () => "postgres://localhost/test" }));
vi.mock("@neondatabase/serverless", () => ({ Pool: class { async end() {} } }));
vi.mock("drizzle-orm/neon-serverless", () => ({ drizzle: () => state.database }));

const app = request(createApp());
const path = "/library/folders";
let auth: { Authorization: string };
let reading: string;
let extra: string;

beforeAll(async () => {
  Object.assign(state, await createTestDatabase());
  const [owner] = await state.database.insert(users).values({ email: "owner@example.com", password: "hash" }).returning();
  auth = { Authorization: "Bearer " + await createAccessToken(owner!.id) };
  const rows = await state.database.insert(readerResources).values(["First", "Second"].map(title => ({
    userId: owner!.id, title, sourceType: "pdf" as const,
  }))).returning();
  reading = rows[0]!.id;
  extra = rows[1]!.id;
});

afterAll(async () => { await state.client?.close(); });

async function membershipVersion(folderId: string) {
  const result = await state.client.query<{ version: string }>(
    "SELECT xmin::text AS version FROM folder_readings WHERE folder_id = $1 AND resource_id = $2",
    [folderId, reading],
  );
  return result.rows[0]?.version;
}

it("keeps unchanged memberships intact across both selection endpoints", async () => {
  const { body: first } = await app.post(path).set(auth).send({ name: "First", readingIds: [reading] }).expect(201);
  expect(first).toMatchObject({ createdAt: expect.any(String), updatedAt: expect.any(String), readingIds: [reading] });
  const { body: second } = await app.post(path).set(auth).send({ name: "Second" }).expect(201);
  const version = await membershipVersion(first.id);
  expect(version).toBeDefined();
  const url = path + "/" + first.id;
  const assign = "/library/readings/" + reading + "/folders";
  await app.put(assign).set(auth).send({ folderIds: [first.id, second.id] })
    .expect(200, { resourceId: reading, folderIds: [first.id, second.id] });
  await app.put(url + "/readings").set(auth).send({ readingIds: [reading, extra] })
    .expect(200, { id: first.id, readingIds: [reading, extra] });
  expect(await membershipVersion(first.id)).toBe(version);
  const renamed = await app.patch(url).set(auth).send({ name: "Research" }).expect(200);
  expect(renamed.body.readingIds.sort()).toEqual([reading, extra].sort());
  await app.put(assign).set(auth).send({ folderIds: [second.id] }).expect(200);
  expect(await membershipVersion(first.id)).toBeUndefined();
  await app.put(url + "/readings").set(auth).send({ readingIds: [] }).expect(200);
  await app.delete(url).set(auth).expect(200, { id: first.id });
  const list = await app.get(path).set(auth).expect(200);
  expect(list.body).toMatchObject([{ id: second.id, readingIds: [reading] }]);
  expect(await state.database.select().from(readerResources)).toHaveLength(2);
});

it("rolls back removals if inserting the new selection fails", async () => {
  const { body } = await app.post(path).set(auth).send({ name: "Rollback", readingIds: [reading] }).expect(201);
  await state.client.exec("ALTER TABLE folder_readings ADD CONSTRAINT reject_insert CHECK (false) NOT VALID");
  try {
    await app.put(path + "/" + body.id + "/readings").set(auth).send({ readingIds: [extra] }).expect(500);
    expect(await membershipVersion(body.id)).toBeDefined();
  } finally {
    await state.client.exec("ALTER TABLE folder_readings DROP CONSTRAINT reject_insert");
  }
});
