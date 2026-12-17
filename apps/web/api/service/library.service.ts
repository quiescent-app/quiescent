import { listLibraryItems } from "../model/library.model.js";
import type { LibraryFilters } from "../utils/libraryFilters.js";

export const libraryService = {
  listItems(userId: string, filters: LibraryFilters) {
    return listLibraryItems({ userId }, filters);
  },
};
