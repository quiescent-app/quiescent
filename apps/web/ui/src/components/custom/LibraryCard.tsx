import { AlertDialog } from "@base-ui/react/alert-dialog";
import { Menu } from "@base-ui/react/menu";
import { Check, Ellipsis, Globe } from "lucide-react";
import { useRef, useState } from "react";
import { Link } from "react-router-dom";

import { ProgressTurtle } from "@/components/custom/ProgressTurtle";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { ApiError } from "@/api/apiClient";
import { useFolderDialog } from "@/library/useFolderDialog";
import { useLibrary } from "@/library/useLibrary";
import { folderService } from "@/service/folders.service";
import { deleteLibraryItem, setLibraryItemStatus } from "@/service/library.service";
import { libraryStatusLabels, type LibraryItem } from "@/types/library";

const openedDateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const statuses = Object.keys(libraryStatusLabels) as LibraryItem["state"][];

function SourceIcon({ domain }: { domain: string }) {
  const [failed, setFailed] = useState(false);
  let faviconUrl: string | null = null;
  try {
    const url = new URL(`https://${domain}/favicon.ico`);
    if (url.host === domain && !url.username && !url.password) faviconUrl = url.href;
  } catch {
    // Uploaded PDFs and missing domains have no website favicon.
  }

  return faviconUrl && !failed ? (
    <img
      src={faviconUrl}
      alt=""
      width={16}
      height={16}
      className="size-4 shrink-0"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  ) : <Globe className="size-4 shrink-0" aria-hidden="true" />;
}

export function LibraryCard({ item, folderId, showStatusTag, onStatusChange, onDelete }: {
  item: LibraryItem;
  folderId?: string;
  showStatusTag: boolean;
  onStatusChange: (id: string, status: LibraryItem["state"], restoreFocus: boolean) => void;
  onDelete: (item: LibraryItem) => void;
}) {
  const open = useFolderDialog();
  const { folderIds, updateMemberships, foldersLoading, foldersError } = useLibrary();
  const [removing, setRemoving] = useState(false);
  const [folderError, setFolderError] = useState("");
  const card = useRef<HTMLElement>(null);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const cancelDelete = useRef<HTMLButtonElement>(null);
  const [statusUpdate, setStatusUpdate] = useState<"idle" | "saving" | "error">("idle");
  const [deleteState, setDeleteState] = useState<"closed" | "confirming" | "deleting" | "error">("closed");
  const isPdf = item.type === "pdf";
  const readMinutes = item.state === "not_started" && !isPdf ? item.estimatedReadingMinutes : null;
  const remainingMinutes = item.state === "reading" && !isPdf ? item.estimatedRemainingMinutes : null;
  const sourceUrl = !isPdf && item.url && /^https?:\/\//i.test(item.url) ? item.url : null;
  const icon = <SourceIcon key={item.domain} domain={item.domain} />;
  const itemKind = isPdf ? "PDF" : "article";
  const deleting = deleteState === "deleting";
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

  async function removeFromFolder() {
    if (!folderId || removing) return;
    setRemoving(true);
    setFolderError("");
    try {
      const remaining = (folderIds.get(item.id) ?? []).filter(id => id !== folderId);
      updateMemberships(await folderService.assign(item.id, remaining));
      document.getElementById("folder-title")?.focus();
    } catch (error) {
      setFolderError(error instanceof ApiError ? error.message : "Changes couldn’t be saved. Check your connection and try again.");
      setRemoving(false);
    }
  }

  async function confirmDelete() {
    if (deleting) return;
    setDeleteState("deleting");
    try {
      await deleteLibraryItem(item.id);
      onDelete(item);
    } catch {
      setDeleteState("error");
    }
  }

  return (
    <article ref={card} className="library-card flex flex-col">
      <div className="grid grid-cols-[minmax(0,1fr)_2rem] items-start gap-2">
        <h3 className="library-card-title min-w-0 wrap-anywhere">
          <span className="mr-1.5 inline-block align-middle text-library-muted-foreground">
            {sourceUrl ? (
              <a
                href={sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Open original article in a new tab: ${item.title}`}
                title={`Open ${item.domain} in a new tab`}
                className="-m-1 block rounded p-1 hover:bg-(--q-hover)"
              >
                {icon}
              </a>
            ) : icon}
          </span>
          {isPdf ? item.title : <Link to={`/library/read/${item.id}`}>{item.title}</Link>}
        </h3>
        <Menu.Root modal={false}>
          <Menu.Trigger
            ref={menuTrigger}
            id={`library-status-${item.id}`}
            aria-label={`Actions for ${item.title}`}
            aria-busy={statusUpdate === "saving"}
            render={<Button variant="ghost" size="icon" className="-mt-1 aria-busy:opacity-60" />}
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
                <Menu.Separator className="my-1 border-t border-library-border" />
                <Menu.Item className="folder-action" disabled={foldersLoading || foldersError || removing}
                  onClick={() => open({ kind: "assign", readingId: item.id, title: item.title }, menuTrigger.current ?? undefined)}>
                  Move to folder…
                </Menu.Item>
                {folderId && (
                  <Menu.Item className="folder-action" disabled={removing || foldersError} onClick={() => void removeFromFolder()}>
                    Remove from this folder
                  </Menu.Item>
                )}
                <Menu.Separator className="my-1 border-t border-library-border" />
                <Menu.Item
                  disabled={statusUpdate === "saving"}
                  onClick={() => setDeleteState("confirming")}
                  className="cursor-pointer rounded-md px-2.5 py-2 text-destructive data-disabled:cursor-default data-disabled:opacity-50 data-highlighted:bg-destructive/10"
                >
                  Delete {itemKind}…
                </Menu.Item>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      </div>
      {((!showStatusTag && item.state === "finished") || isPdf) && (
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-library-muted-foreground">
          {!showStatusTag && item.state === "finished" && (
            <span className="inline-flex items-center gap-1 font-semibold text-(--workspace-finished)">
              <Check className="size-3.5" aria-hidden="true" /> Finished
            </span>
          )}
          {isPdf && <span>PDF unavailable</span>}
        </div>
      )}
      {(readMinutes || item.lastOpenedAt || showStatusTag) && (
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-library-muted-foreground">
          {readMinutes ? <span>{readMinutes} min read</span> : null}
          {item.lastOpenedAt && (
            <p>Last opened <time dateTime={item.lastOpenedAt}>{openedDateFormat.format(new Date(item.lastOpenedAt))}</time></p>
          )}
          {showStatusTag && (
            <span className="library-status-label ml-auto text-[0.6875rem] font-semibold" data-state={item.state}>
              {item.state === "reading" ? "In progress" : libraryStatusLabels[item.state]}
            </span>
          )}
        </div>
      )}
      {item.state === "reading" && (
        <div className="mt-auto flex items-center gap-4 pt-3 text-xs tabular-nums">
          {remainingMinutes ? <span>{remainingMinutes} min left</span> : null}
          <div className="relative min-w-0 flex-1">
            <Progress
              value={progress}
              aria-label={`Reading progress for ${item.title}`}
              className="[&_[data-slot=progress-indicator]]:bg-(--q-harbor) [&_[data-slot=progress-track]]:bg-library-border"
            />
            <ProgressTurtle progress={progress} />
          </div>
          <span className="min-w-7 text-right">{progress}%</span>
        </div>
      )}
      {folderError && <p role="alert" className="mt-2 text-xs text-destructive">{folderError}</p>}
      {statusUpdate === "error" && <p role="alert" className="mt-2 text-xs text-destructive">Couldn’t update the status. Try again.</p>}
      <AlertDialog.Root open={deleteState !== "closed"} onOpenChange={(open) => {
        if (!open && !deleting) setDeleteState("closed");
      }}>
        <AlertDialog.Portal container={card}>
          <AlertDialog.Backdrop className="fixed inset-0 z-40 bg-black/30" />
          <AlertDialog.Popup
            initialFocus={cancelDelete}
            finalFocus={() => deleting ? false : menuTrigger.current}
            aria-busy={deleting}
            className="fixed top-1/2 left-1/2 z-50 grid max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 gap-3 overflow-y-auto rounded-xl border border-library-border bg-card p-5 text-card-foreground shadow-lg"
          >
            <AlertDialog.Title className="workspace-title text-xl">Delete {itemKind}?</AlertDialog.Title>
            <AlertDialog.Description className="wrap-anywhere text-sm text-library-muted-foreground">
              “{item.title}” and its reading history will be deleted from your Library.
            </AlertDialog.Description>
            {deleteState === "error" && <p role="alert" className="text-sm text-destructive">Couldn’t delete this {itemKind}. Try again.</p>}
            <div className="mt-1 flex justify-end gap-2">
              <AlertDialog.Close ref={cancelDelete} disabled={deleting} render={<Button variant="outline" />}>Cancel</AlertDialog.Close>
              <Button type="button" variant="destructive" disabled={deleting} onClick={() => void confirmDelete()}>
                {deleting ? "Deleting…" : `Delete ${itemKind}`}
              </Button>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </article>
  );
}
