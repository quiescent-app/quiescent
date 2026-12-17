import { ExtensionInstallBanner } from "@/components/custom/ExtensionInstallBanner";
import { useExtensionPresence } from "@/hooks/useExtensionPresence";
import { FolderMenu } from "@/library/FolderMenu";
import { useFolderDialog } from "@/library/useFolderDialog";
import { useLayoutEffect, useRef, useState } from "react";
import { ChevronLeft, Plus } from "lucide-react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { LibraryCard } from "@/components/custom/LibraryCard";
import { Button } from "@/components/ui/button";
import { FolderIcon } from "@/library/FolderIcon";
import { FolderOverview, ReadingCount } from "@/library/FolderOverview";
import { overviewUrl, readingLabel, useLibrary } from "@/library/useLibrary";
import { libraryStatusLabels, type LibraryItem } from "@/types/library";

const lanes = [
  { state: "reading", empty: "Nothing in progress. Open something from Read Later to start." },
  { state: "not_started", empty: "Nothing saved for later. Save an article to add it here." },
  { state: "finished", empty: "Nothing finished yet. Finished articles will appear here." },
] as const;

function Readings({ folderId }: { folderId: string | null }) {
  const open = useFolderDialog();
  const { items, contents, folders, updateStatus, removeItem } = useLibrary();
  const [sort, setSort] = useState("newest");
  const focusTarget = useRef<string | null>(null);
  const folder = folders.find(entry => entry.id === folderId);
  const readings = folderId ? contents.get(folderId) : items;

  useLayoutEffect(() => {
    if (focusTarget.current) document.getElementById(focusTarget.current)?.focus();
    focusTarget.current = null;
  }, [items]);

  if (!readings) return <Navigate replace to={overviewUrl} />;
  const visible = [...readings].sort((a, b) => sort === "oldest"
    ? Date.parse(a.createdAt) - Date.parse(b.createdAt)
    : Date.parse(b.createdAt) - Date.parse(a.createdAt));

  function card(item: LibraryItem) {
    return (
      <li key={item.id} className="min-w-0">
        <LibraryCard item={item} folderId={folder?.id} showStatusTag={!!folderId}
          onStatusChange={(id, state, restoreFocus) => {
            if (restoreFocus) focusTarget.current = "library-status-" + id;
            updateStatus(id, state);
          }}
          onDelete={() => {
            focusTarget.current = folderId ? "folder-title" : "library-" + item.state;
            removeItem(item.id);
          }}
        />
      </li>
    );
  }

  return (
    <>
      {folderId && (
        <div className="max-w-[60rem]">
          <Link to={overviewUrl} className="inline-flex items-center gap-1 text-sm text-(--q-harbor) hover:underline">
            <ChevronLeft className="size-3" />Back to all folders
          </Link>
          <div className="my-4 flex items-center gap-4">
            <FolderIcon filled={visible.length > 0} color={folder?.color} className="size-11" />
            <div className="grid min-w-0 gap-2">
              <h2 id="folder-title" tabIndex={-1} className="workspace-title text-[clamp(2rem,5cqw,2.5rem)] leading-none wrap-anywhere">
                {folder?.name ?? "Unfiled readings"}
              </h2>
              <ReadingCount items={visible} />
            </div>
            {folder && <FolderMenu folder={folder} />}
          </div>
        </div>
      )}
      {(!folderId || visible.length > 0) && (
        <div className="library-controls">
          <label>
            Sort
            <select value={sort} onChange={event => setSort(event.target.value)}>
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
            </select>
          </label>
        </div>
      )}
      {folderId ? (
        visible.length ? <ul className="grid gap-3 *:grid @[43rem]:grid-cols-2 @[54rem]:grid-cols-3">{visible.map(card)}</ul>
          : folder ? (
            <div className="flex max-w-[60rem] flex-wrap items-center gap-3 rounded-[10px] border border-dashed border-library-border px-4 py-3 text-sm text-(--q-text)">
              <span className="inline-flex items-center gap-3">
                <FolderIcon color={folder.color} className="size-6" />
                No readings yet.
              </span>
              <Button variant="outline" size="lg" className="border-library-border bg-card px-4 text-card-foreground"
                onClick={event => open({ kind: "manage", folder }, event.currentTarget)}>
                Add readings
              </Button>
            </div>
          ) : <p className="text-sm text-library-muted-foreground">All readings are filed.</p>
      ) : (
        <div className="grid items-start gap-3 @[43rem]:grid-cols-2 @[54rem]:grid-cols-3">
          {lanes.map(({ state, empty }) => {
            const entries = visible.filter(item => item.state === state);
            return (
              <section className="library-lane" data-state={state} key={state} aria-labelledby={"library-" + state}>
                <header>
                  <h2 id={"library-" + state} tabIndex={-1}>{libraryStatusLabels[state]}</h2>
                  <span aria-label={entries.length + " items"}>{entries.length}</span>
                </header>
                {entries.length ? <ul className="grid gap-2.5">{entries.map(card)}</ul>
                  : <p className="px-1 py-3 text-sm leading-5 text-library-muted-foreground">{empty}</p>}
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}

export default function LibraryPage() {
  const open = useFolderDialog();
  const extension = useExtensionPresence();
  const [params] = useSearchParams();
  const byFolder = params.get("view") === "folders";
  const folderId = byFolder ? params.get("folder") : null;
  const { loading, foldersLoading, itemsError, foldersError, refresh, items, folders } = useLibrary();
  const busy = loading || (byFolder && foldersLoading);
  const failed = (itemsError && !items.length) || (byFolder && foldersError && !folders.length);

  return (
    <section aria-labelledby="library-title" className="min-w-0 flex-1 bg-library-background px-4 pt-6 pb-16 text-library-foreground md:px-8 md:pt-10">
      <div className="@container mx-auto w-full max-w-[92rem]">
        <header className={folderId ? "sr-only focus-within:not-sr-only" : "mb-4 border-b border-library-border"}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <h1 tabIndex={-1} id="library-title" className="workspace-title text-4xl leading-none">Library</h1>
              {!folderId && !loading && !itemsError && (
                <p className="mt-1.5 text-sm text-library-muted-foreground">
                  {!foldersLoading && !foldersError && `${folders.length} ${folders.length === 1 ? "folder" : "folders"} · `}
                  {readingLabel(items.length)}
                </p>
              )}
            </div>
            {!folderId && !busy && !foldersLoading && !failed && (
              <Button size="lg" className="folder-primary" onClick={event => open({ kind: "create" }, event.currentTarget)}>
                <Plus />New folder
              </Button>
            )}
          </div>
          <nav aria-label="Library views" className="mt-2 flex gap-6 text-sm text-(--q-text)">
            {[["By status", "/library"], ["By folder", overviewUrl]].map(([label, url], index) => (
              <Link key={url} to={url} aria-current={byFolder === Boolean(index) ? "page" : undefined}
                className="-mb-px border-b-2 border-transparent py-3 hover:text-(--q-harbor) aria-[current=page]:border-current aria-[current=page]:text-library-foreground">
                {label}
              </Link>
            ))}
          </nav>
        </header>
        {extension === "missing" && <ExtensionInstallBanner />}
        {(itemsError || foldersError) && (
          <div role="alert" className="mb-4 flex flex-wrap items-center gap-3 text-sm">
            {itemsError ? "Your library couldn’t be loaded." : "Your folders couldn’t be loaded."}
            <Button variant="outline" size="sm" onClick={refresh}>Try again</Button>
          </div>
        )}
        {busy ? <p role="status">Loading your library…</p> : !failed && (
          byFolder && !folderId ? <FolderOverview /> : <Readings folderId={folderId} />
        )}
      </div>
    </section>
  );
}
