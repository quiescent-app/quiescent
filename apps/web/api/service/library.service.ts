import { listLibraryItems } from "../model/library.model.js";
import type { LibraryFilters } from "../utils/libraryFilters.js";

const wordsPerMinute = 250;

export const libraryService = {
  async listItems(userId: string, filters: LibraryFilters) {
    const items = await listLibraryItems({ userId }, filters);
    // Cards can change status without refetching the Library.
    return items.map(({ wordCount, ...item }) => ({
      ...item,
      estimatedReadingMinutes: wordCount ? Math.ceil(wordCount / wordsPerMinute) : null,
      estimatedRemainingMinutes: wordCount && item.readingProgress < 100
        ? Math.ceil(wordCount * (100 - item.readingProgress) / (100 * wordsPerMinute))
        : null,
    }));
  },
};
