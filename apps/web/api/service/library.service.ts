import { LIBRARY_PAGE_SIZE, listLibraryItems, pageLibraryItems } from "../model/library.model.js";
import { encodeLibraryCursor, libraryStatuses, type LibraryPageQuery, type LibraryStatus } from "../utils/libraryPagination.js";

export const libraryService = {
  listItems(userId: string) {
    return listLibraryItems({ userId });
  },

  async pageItems(userId: string, query: LibraryPageQuery) {
    const result = await pageLibraryItems({ userId }, query);
    function page(status: LibraryStatus) {
      const matches = result.items.filter((item) => item.state === status);
      const items = matches.slice(0, LIBRARY_PAGE_SIZE).map(({ cursorAt, ...item }) => {
        void cursorAt;
        return item;
      });
      const last = matches[LIBRARY_PAGE_SIZE - 1];
      return {
        items,
        total: result.totals[status] ?? 0,
        nextCursor: last && matches.length > LIBRARY_PAGE_SIZE
          ? encodeLibraryCursor(query, status, { at: last.cursorAt, id: last.id }) : null,
      };
    }

    if (query.status) return { status: query.status, ...page(query.status) };
    return { sources: result.sources, pages: Object.fromEntries(libraryStatuses.map((status) => [status, page(status)])) };
  },
};
