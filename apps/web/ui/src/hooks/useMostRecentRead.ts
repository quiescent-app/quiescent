import { useLibrary } from "@/library/useLibrary";

export function useMostRecentRead() {
  const { items } = useLibrary();
  let latest = -Infinity;
  let resourceId: string | null = null;
  for (const item of items) {
    if (!item.lastOpenedAt) continue;
    const opened = Date.parse(item.lastOpenedAt);
    if (opened > latest) {
      latest = opened;
      resourceId = item.id;
    }
  }
  return resourceId;
}
