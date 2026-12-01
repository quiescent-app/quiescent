import { BookOpen } from "lucide-react";
import { useEffect, useState } from "react";

import { apiRequest } from "@/api/apiClient";
import { LibraryCard } from "@/components/custom/LibraryCard";
import { Button } from "@/components/ui/button";
import type { LibraryItem } from "@/types/library";

type LibraryResult = { items: LibraryItem[] } | { error: true };

const lanes = [
  { state: "reading", title: "Reading", empty: "Nothing in progress. Open something from Read Later to start." },
  { state: "not_started", title: "Read Later", empty: "Nothing saved for later. Save an article to add it here." },
  { state: "finished", title: "Finished", empty: "Nothing finished yet. Finished articles will appear here." },
] as const;

const defaultFilters = { sort: "newest", type: "", source: "" };

function LibraryBoard({ items }: { items: LibraryItem[] }) {
  const [filters, setFilters] = useState(defaultFilters);
  const sources = [...new Set(items.map((item) => item.domain))].sort((a, b) => a.localeCompare(b));
  const visible = items.filter((item) =>
    (!filters.type || item.type === filters.type) && (!filters.source || item.domain === filters.source)
  ).sort((a, b) => filters.sort === "oldest"
    ? a.createdAt.localeCompare(b.createdAt)
    : b.createdAt.localeCompare(a.createdAt));
  const filtered = filters.type || filters.source || filters.sort !== defaultFilters.sort;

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
          <select value={filters.source} onChange={(event) => setFilters({ ...filters, source: event.target.value })}>
            <option value="">All sites</option>
            {sources.map((source) => <option key={source}>{source}</option>)}
          </select>
        </label>
        {filtered && <button type="button" onClick={() => setFilters(defaultFilters)}>Clear filters</button>}
      </div>
      {visible.length === 0 ? <p role="status" className="mt-6 text-library-muted-foreground">No items match these filters.</p> : (
        <div className="grid items-start gap-3 @[43rem]:grid-cols-2 @[54rem]:grid-cols-3">
          {lanes.map(({ state, title, empty }) => {
            const entries = visible.filter((item) => item.state === state);
            return (
              <section className="library-lane" data-state={state} key={state} aria-labelledby={`library-${state}`}>
                <header>
                  <h2 id={`library-${state}`}>{title}</h2>
                  <span aria-label={`${entries.length} items`}>{entries.length}</span>
                </header>
                {entries.length ? (
                  <ul className="grid gap-2.5">
                    {entries.map((item) => <li key={item.id} className="min-w-0"><LibraryCard item={item} /></li>)}
                  </ul>
                ) : <p className="px-1 py-3 text-sm leading-5 text-library-muted-foreground">{filtered ? "No matching items." : empty}</p>}
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}

export default function LibraryPage() {
  const [result, setResult] = useState<LibraryResult | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    apiRequest<LibraryItem[]>("reader/library", { signal: controller.signal })
      .then((items) => {
        if (!controller.signal.aborted) setResult({ items });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ error: true });
      });
    return () => controller.abort();
  }, [attempt]);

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
        ) : result.items.length === 0 ? (
          <div className="flex min-h-80 flex-col items-center justify-center px-6 py-16 text-center">
            <span className="mb-5 flex size-14 items-center justify-center rounded-xl bg-library-accent">
              <BookOpen className="size-7 text-library-icon" aria-hidden="true" />
            </span>
            <h2 className="font-serif text-2xl font-normal">Your library is empty</h2>
            <p className="mt-2 max-w-sm text-sm leading-6 text-library-muted-foreground">
              Articles and PDFs you save will appear here, along with your reading progress.
            </p>
          </div>
        ) : (
          <LibraryBoard items={result.items} />
        )}
      </div>
    </section>
  );
}
