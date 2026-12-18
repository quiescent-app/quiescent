import { expect, it, vi } from "vitest";
import { readerResources } from "../../schema/readerResource.schema.js";
import { users } from "../../schema/user.schema.js";
import { libraryService } from "../../service/library.service.js";
import { createTestDatabase } from "../database/database.js";

const state = vi.hoisted(() => ({} as Awaited<ReturnType<typeof createTestDatabase>>));
vi.mock("../../db/client.js", () => state);

it("rounds Read Later estimates up at 250 words per minute and ignores markup", async () => {
  Object.assign(state, await createTestDatabase());
  const { database, client } = state;
  try {
    const [owner] = await database.insert(users).values({ email: "reader@example.com", password: "hash" }).returning();
    const article = { userId: owner!.id, sourceType: "url" as const, sourceDomain: "example.com" };
    const text = `<p>${"word ".repeat(249)}<a href="https://example.com">last</a></p>`;
    await database.insert(readerResources).values([
      { ...article, title: "Exact", url: "https://example.com/1", content: text },
      { ...article, title: "Extra", url: "https://example.com/2", content: text + "<p>extra</p>" },
      { ...article, title: "Empty", url: "https://example.com/3", content: "<p>&nbsp;</p>" },
      { ...article, title: "Started", url: "https://example.com/4", content: text, status: "reading" },
    ]);

    const items = await libraryService.listItems(owner!.id, { sort: null, type: null, source: null });
    expect(Object.fromEntries(items.map(item => [item.title, item.estimatedReadingMinutes]))).toEqual({
      Exact: 1, Extra: 2, Empty: null, Started: null,
    });
  } finally {
    await client.close();
  }
});
