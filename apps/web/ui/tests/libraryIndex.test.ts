import { expect, it } from "vitest";
import { indexLibrary } from "../src/library/useLibrary";
import type { LibraryItem, ReadingFolder } from "../src/types/library";

it("indexes multiple memberships using the original reading and derives Unfiled", () => {
  const items = [{ id: "1", state: "finished" }, { id: "2" }] as LibraryItem[];
  const folders = ["a", "b"].map(id => ({ id, readingIds: ["1"] })) as ReadingFolder[];
  const index = indexLibrary(items, folders);
  expect(index.folderIds.get("1")).toEqual(["a", "b"]);
  expect(index.contents.get("b")?.[0]).toBe(items[0]);
  expect(index.unfiled).toEqual([items[1]]);
  expect(indexLibrary(items, []).unfiled).toEqual(items);
  expect(indexLibrary(items.slice(0, 1), folders).unfiled).toEqual([]);
});
