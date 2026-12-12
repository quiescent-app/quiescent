import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";

import { listLibraryItems } from "@/service/library.service";
import { readingHistoryChanged } from "@/utils/readingHistoryEvents";

export function useMostRecentRead() {
  const { pathname } = useLocation();
  const [resourceId, setResourceId] = useState<string | null>(null);

  useEffect(() => {
    let controller: AbortController;

    function refresh() {
      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;
      void listLibraryItems(signal).then((items) => {
        if (signal.aborted) return;
        const opened = items.filter((item) => item.lastOpenedAt !== null);
        opened.sort((a, b) => Date.parse(b.lastOpenedAt!) - Date.parse(a.lastOpenedAt!));
        setResourceId(opened[0]?.id ?? null);
      }).catch(() => {
        if (!signal.aborted) setResourceId(null);
      });
    }

    refresh();
    window.addEventListener(readingHistoryChanged, refresh);
    window.addEventListener("focus", refresh);
    return () => {
      controller.abort();
      window.removeEventListener(readingHistoryChanged, refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [pathname]);

  return resourceId;
}
