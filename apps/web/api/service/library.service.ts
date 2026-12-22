import { listLibraryItems } from "../model/library.model.js";
import type { LibraryFilters } from "../utils/libraryFilters.js";

const wordsPerMinute = 250;

export const libraryService = {
  async listItems(userId: string, filters: LibraryFilters) {
    const items = await listLibraryItems({ userId }, filters);
    return items.map(({ wordCount, ...item }) => ({
      ...item,
      estimatedReadingMinutes: wordCount ? Math.ceil(wordCount / wordsPerMinute) : null,
    }));
  },
};
