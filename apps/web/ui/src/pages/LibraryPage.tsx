import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { ExtensionInstallBanner } from "@/components/custom/ExtensionInstallBanner";
import { LibraryCard } from "@/components/custom/LibraryCard";
import { Button } from "@/components/ui/button";
import { useExtensionPresence } from "@/hooks/useExtensionPresence";
import { listLibraryItems } from "@/service/library.service";
import { libraryStatusLabels, type LibraryItem } from "@/types/library";

type LibraryResult = { items: LibraryItem[] } | { error: true };

const lanes = [
  { state: "reading", empty: "Nothing in progress. Open something from Read Later to start." },
  { state: "not_started", empty: "Nothing saved for later. Save an article to add it here." },
  { state: "finished", empty: "Nothing finished yet. Finished articles will appear here." },
] as const;

const defaultFilters = { sort: "newest", type: "", source: "" };

function LibraryBoard({ items, onStatusChange, onDelete }: {
  items: LibraryItem[];
  onStatusChange: (id: string, status: LibraryItem["state"], restoreFocus: boolean) => void;
  onDelete: (item: LibraryItem) => void;
}) {
  const [filters, setFilters] = useState(defaultFilters);
  const sources = [...new Set(items.map((item) => item.domain))].sort((a, b) => a.localeCompare(b));
  const source = sources.includes(filters.source) ? filters.source : "";
  const visible = items.filter((item) =>
    (!filters.type || item.type === filters.type) && (!source || item.domain === source)
  ).sort((a, b) => filters.sort === "oldest"
    ? a.createdAt.localeCompare(b.createdAt)
    : b.createdAt.localeCompare(a.createdAt));
  const filtered = Boolean(filters.type || source);
  const canClearFilters = filtered || filters.sort !== defaultFilters.sort;

  return (
    <>
      <div className="library-controls">
        <label>
          Sort
          <select value={filters.sort} onChange={(event) => setFilters({ ...filters, sort: event.target.value })}>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </select>
        </label>
        <label>
          Type
          <select value={filters.type} onChange={(event) => setFilters({ ...filters, type: event.target.value })}>
            <option value="">All types</option>
            <option value="article">Article</option>
            <option value="pdf">PDF</option>
          </select>
        </label>
        <label>
          Source
          <select value={source} onChange={(event) => setFilters({ ...filters, source: event.target.value })}>
            <option value="">All sites</option>
            {sources.map((source) => <option key={source}>{source}</option>)}
          </select>
        </label>
        {canClearFilters && <button type="button" onClick={() => setFilters(defaultFilters)}>Clear filters</button>}
      </div>
      <div className="grid items-start gap-3 @[43rem]:grid-cols-2 @[54rem]:grid-cols-3">
        {lanes.map(({ state, empty }) => {
          const entries = visible.filter((item) => item.state === state);
          return (
            <section className="library-lane" data-state={state} key={state} aria-labelledby={`library-${state}`}>
              <header>
                <h2 id={`library-${state}`} tabIndex={-1}>{libraryStatusLabels[state]}</h2>
                <span aria-label={`${entries.length} items`}>{entries.length}</span>
              </header>
              {entries.length ? (
                <ul className="grid gap-2.5">
                  {entries.map((item) => (
                    <li key={item.id} className="min-w-0"><LibraryCard item={item} onStatusChange={onStatusChange} onDelete={onDelete} /></li>
                  ))}
                </ul>
              ) : <p className="px-1 py-3 text-sm leading-5 text-library-muted-foreground">{filtered && items.length > 0 ? "No matching items." : empty}</p>}
            </section>
          );
        })}
      </div>
    </>
  );
}

export default function LibraryPage() {
  const [result, setResult] = useState<LibraryResult | null>(null);
  const [attempt, setAttempt] = useState(0);
  const focusTarget = useRef<string | null>(null);
  const extension = useExtensionPresence();

  useEffect(() => {
    const controller = new AbortController();
    listLibraryItems(controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) setResult({ items });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ error: true });
      });
    return () => controller.abort();
  }, [attempt]);

  useLayoutEffect(() => {
    if (focusTarget.current === null) return;
    document.getElementById(focusTarget.current)?.focus();
    focusTarget.current = null;
  }, [result]);

  function updateItemStatus(id: string, state: LibraryItem["state"], restoreFocus: boolean) {
    if (restoreFocus) focusTarget.current = `library-status-${id}`;
    setResult((current) => current && "items" in current
      ? { items: current.items.map((item) => item.id === id ? { ...item, state } : item) }
      : current);
  }

  function removeItem(item: LibraryItem) {
    focusTarget.current = `library-${item.state}`;
    setResult((current) => current && "items" in current
      ? { items: current.items.filter(({ id }) => id !== item.id) }
      : current);
  }

  return (
    <section
      aria-labelledby="library-title"
      className="min-w-0 flex-1 bg-library-background px-4 pt-6 pb-16 text-library-foreground md:px-8 md:pt-10"
    >
      <div className="@container mx-auto w-full max-w-[92rem]">
        <header className="border-b border-library-border pb-3">
          <h1 id="library-title" className="workspace-title text-[2.125rem] leading-none">
            Library
          </h1>
        </header>

        {extension === "missing" && <ExtensionInstallBanner />}

        {result === null ? (
          <p role="status" className="mt-7 text-sm text-library-muted-foreground">Loading your library…</p>
        ) : "error" in result ? (
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <p role="alert" className="text-sm">Your library couldn’t be loaded.</p>
            <Button variant="outline" size="sm" onClick={() => {
              setResult(null);
              setAttempt((previous) => previous + 1);
            }}>Try again</Button>
          </div>
        ) : (
          <LibraryBoard items={result.items} onStatusChange={updateItemStatus} onDelete={removeItem} />
        )}
      </div>
    </section>
  );
}
