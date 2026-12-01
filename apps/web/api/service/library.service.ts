import { listLibraryItems } from "../model/library.model.js";

export const libraryService = {
  listItems(userId: string) {
    return listLibraryItems({ userId });
  },
};
