import { BookOpen } from "lucide-react";
import { useEffect, useState } from "react";

import { apiRequest } from "@/api/apiClient";
import { LibraryCard } from "@/components/custom/LibraryCard";
import { Button } from "@/components/ui/button";
import type { LibraryItem } from "@/types/library";

type LibraryResult = { items: LibraryItem[] } | { error: true };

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
      <div className="@container mx-auto w-full max-w-272">
        <header className="flex items-baseline gap-6 border-b border-library-border">
          <h1 id="library-title" className="font-serif text-[28px] leading-10 font-normal">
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
          <ul
            aria-label="Saved reading items"
            className="mt-7 grid grid-cols-1 gap-3 @[600px]:grid-cols-2 @[960px]:grid-cols-3"
          >
            {result.items.map((item) => (
              <li key={item.id} className="min-w-0">
                <LibraryCard item={item} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
