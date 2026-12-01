import { Check, Turtle } from "lucide-react";
import { Link } from "react-router-dom";

import { Progress } from "@/components/ui/progress";
import { formatDate } from "@/utils/format";
import type { LibraryItem } from "@/types/library";

const openedDateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

export function LibraryCard({ item }: { item: LibraryItem }) {
  const isPdf = item.type === "pdf";
  const progress = Number.isFinite(item.readingProgress)
    ? Math.min(100, Math.max(0, item.readingProgress))
    : 0;

  return (
    <article className="library-card">
      <h3 className="workspace-title text-[1.375rem] leading-[1.12] wrap-anywhere">
        {isPdf ? item.title : <Link to={`/library/read/${item.id}`}>{item.title}</Link>}
      </h3>
      <p className="mt-2 text-sm wrap-anywhere italic text-library-muted-foreground">{item.domain}</p>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-library-muted-foreground">
        <span>Saved <time dateTime={item.createdAt}>{formatDate(item.createdAt)}</time></span>
        {item.state === "finished" && (
          <span className="inline-flex items-center gap-1 font-semibold text-(--workspace-finished)">
            <Check className="size-3.5" aria-hidden="true" /> Finished
          </span>
        )}
        {isPdf && <span>PDF unavailable</span>}
      </div>
      {item.lastOpenedAt && (
        <p className="mt-1.5 text-xs text-library-muted-foreground">
          Last opened <time dateTime={item.lastOpenedAt}>{openedDateFormat.format(new Date(item.lastOpenedAt))}</time>
        </p>
      )}
      {item.state === "reading" && (
        <div className="mt-3 flex items-center gap-4 text-xs tabular-nums">
          <div className="relative min-w-0 flex-1">
            <Progress
              value={progress}
              aria-label={`Reading progress for ${item.title}`}
              className="[&_[data-slot=progress-indicator]]:bg-(--q-harbor) [&_[data-slot=progress-track]]:bg-library-border"
            />
            <Turtle aria-hidden="true" className="library-progress-marker" style={{ left: `${progress}%` }} />
          </div>
          <span className="min-w-7 text-right">{progress}%</span>
        </div>
      )}
    </article>
  );
}
