import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useLibrary } from "./useLibrary";

const pageSize = 10;

export function ReadingPicker({ selected, toggle }: { selected: string[]; toggle: (id: string) => void }) {
  const { items } = useLibrary();
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const matches = items.filter(item => item.title.toLowerCase().includes(query.trim().toLowerCase()));
  const pages = Math.ceil(matches.length / pageSize);
  const current = Math.max(0, Math.min(page, pages - 1));
  return (
    <div className="grid min-w-0 gap-2">
      <input type="search" aria-label="Search your library" placeholder="Search your library" className="folder-input pl-3"
        value={query} onChange={event => { setQuery(event.target.value); setPage(0); }} />
      <span className="text-xs text-library-muted-foreground" aria-live="polite">{selected.length} of 20 selected</span>
      {matches.length ? (
        <ul className="max-h-[32dvh] overflow-y-auto rounded-lg border border-library-border" aria-label="Library items" key={current + query}>
          {matches.slice(current * pageSize, (current + 1) * pageSize).map(item => (
            <li key={item.id}>
              <label className="flex min-h-10 cursor-pointer items-center gap-3 px-3 py-2 hover:bg-(--q-hover)">
                <input type="checkbox" checked={selected.includes(item.id)} onChange={() => toggle(item.id)} />
                <span className="wrap-anywhere">{item.title}</span>
              </label>
            </li>
          ))}
        </ul>
      ) : <p>{items.length ? "No readings match your search." : "Your Library is empty."}</p>}
      {pages > 1 && (
        <div className="flex items-center justify-between">
          <Button type="button" variant="outline" disabled={!current} onClick={() => setPage(current - 1)}>Previous</Button>
          <span>{current + 1} / {pages}</span>
          <Button type="button" variant="outline" disabled={current + 1 === pages} onClick={() => setPage(current + 1)}>Next</Button>
        </div>
      )}
    </div>
  );
}
