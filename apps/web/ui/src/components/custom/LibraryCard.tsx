import { Menu } from "@base-ui/react/menu";
import { Check, Ellipsis, Turtle } from "lucide-react";
import { useRef, useState } from "react";
import { Link } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { setLibraryItemStatus } from "@/service/library.service";
import { libraryStatusLabels, type LibraryItem } from "@/types/library";
import { formatDate } from "@/utils/format";

const openedDateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const statuses = Object.keys(libraryStatusLabels) as LibraryItem["state"][];

export function LibraryCard({ item, onStatusChange }: {
  item: LibraryItem;
  onStatusChange: (id: string, status: LibraryItem["state"], restoreFocus: boolean) => void;
}) {
  const card = useRef<HTMLElement>(null);
  const [statusUpdate, setStatusUpdate] = useState<"idle" | "saving" | "error">("idle");
  const isPdf = item.type === "pdf";
  const progress = Number.isFinite(item.readingProgress)
    ? Math.min(100, Math.max(0, item.readingProgress))
    : 0;

  async function changeStatus(status: LibraryItem["state"]) {
    if (status === item.state || statusUpdate === "saving") return;
    const hadFocus = card.current?.contains(document.activeElement);
    setStatusUpdate("saving");
    try {
      const savedStatus = await setLibraryItemStatus(item.id, status);
      const active = document.activeElement;
      const restoreFocus = Boolean(hadFocus && (active === document.body || card.current?.contains(active)));
      onStatusChange(item.id, savedStatus, restoreFocus);
      setStatusUpdate("idle");
    } catch {
      setStatusUpdate("error");
    }
  }

  return (
    <article ref={card} className="library-card">
      <div className="flex items-start justify-between gap-2">
        <h3 className="workspace-title min-w-0 text-[1.375rem] leading-[1.12] wrap-anywhere">
          {isPdf ? item.title : <Link to={`/library/read/${item.id}`}>{item.title}</Link>}
        </h3>
        <Menu.Root modal={false}>
          <Menu.Trigger
            id={`library-status-${item.id}`}
            aria-label={`Change status for ${item.title}`}
            aria-busy={statusUpdate === "saving"}
            render={<Button variant="ghost" size="icon" className="-mt-1 -mr-1 aria-busy:opacity-60" />}
          >
            <Ellipsis aria-hidden="true" />
          </Menu.Trigger>
          <Menu.Portal container={card}>
            <Menu.Positioner align="end" sideOffset={4} className="z-40">
              <Menu.Popup className="max-h-(--available-height) w-52 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-xl border border-library-border bg-card p-1 text-sm text-card-foreground shadow-[0_8px_24px_rgb(0_0_0/0.14)]">
                <Menu.RadioGroup
                  value={item.state}
                  disabled={statusUpdate === "saving"}
                  onValueChange={(status: LibraryItem["state"]) => void changeStatus(status)}
                >
                  <Menu.GroupLabel className="px-2.5 pt-2 pb-1 text-xs font-semibold tracking-wide text-library-muted-foreground uppercase">
                    Change status
                  </Menu.GroupLabel>
                  {statuses.map((status) => (
                    <Menu.RadioItem key={status} value={status} closeOnClick className="flex cursor-pointer items-center gap-3 rounded-md px-2.5 py-1.5 data-highlighted:bg-(--q-hover)">
                      <span aria-hidden="true" className="grid size-3.5 place-items-center rounded-full border border-current">
                        <Menu.RadioItemIndicator className="size-1.5 rounded-full bg-current" />
                      </span>
                      <span className="library-status-label" data-state={status}>{libraryStatusLabels[status]}</span>
                    </Menu.RadioItem>
                  ))}
                </Menu.RadioGroup>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      </div>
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
      {statusUpdate === "error" && <p role="alert" className="mt-2 text-xs text-destructive">Couldn’t update the status. Try again.</p>}
    </article>
  );
}
